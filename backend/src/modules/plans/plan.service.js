import { Organization, OrganizationMember, Plan, Project } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { ALL_FEATURES, DEFAULT_PLANS, EMAIL_FEATURE_KEYS, FEATURE_KEYS, featureLabel } from './plan.constants.js';

const planInclude = { model: Plan, as: 'plan' };
export const withPlan = () => [planInclude];

const normalizeFeatures = (features = {}) => Object.fromEntries(FEATURE_KEYS.map((key) => [key, Boolean(features[key])]));

/** What the plan alone gives; organizations without a plan have everything. */
const planFeatures = (plan) => (plan ? normalizeFeatures(plan.features) : { ...ALL_FEATURES });

/** Only known features that really differ from the plan, so a later plan change is not masked by stale entries. */
function cleanOverrides(overrides, plan) {
  const base = planFeatures(plan);
  return Object.fromEntries(
    Object.entries(overrides ?? {}).filter(([key, value]) => FEATURE_KEYS.includes(key) && typeof value === 'boolean' && value !== base[key]),
  );
}

/**
 * What an organization may use: its plan, then anything the super admin turned on or off for this organization.
 * Organizations without a plan (created before plans existed and never assigned) keep full access.
 * `organization.plan` must be loaded.
 */
export function entitlementsFor(organization) {
  const plan = organization?.plan;
  const overrides = cleanOverrides(organization?.featureOverrides, plan);
  const billedSeats = Number.isFinite(organization?.billedSeats) && organization.billedSeats > 0 ? organization.billedSeats : null;
  return {
    planId: plan?.id ?? null,
    planName: plan?.name ?? null,
    features: { ...planFeatures(plan), ...overrides },
    /** Features that differ from the plan for this organization only. */
    customFeatures: Object.keys(overrides),
    /** Stripe seat quantity when the org pays per seat; otherwise the plan’s people cap. */
    billedSeats,
    limits: {
      members: billedSeats ?? plan?.maxMembers ?? null,
      projects: plan?.maxProjects ?? null,
    },
  };
}

const loadOrganization = (organizationId) => Organization.findByPk(organizationId, { include: withPlan() });

export function assertFeature(organization, key) {
  const entitlements = entitlementsFor(organization);
  if (entitlements.features[key]) return;
  const message = entitlements.customFeatures.includes(key)
    ? `${featureLabel(key)} is turned off for your organization. Ask the portal administrator to turn it on.`
    : `The ${entitlements.planName} plan does not include ${featureLabel(key).toLowerCase()}. Ask the portal administrator to upgrade.`;
  throw new ApiError(403, message, {
    code: 'plan_feature',
    feature: key,
  });
}

/** Route guard for a plan feature in the current organization (`req.organization` comes with its plan). */
export const requireFeature = (key) => (req, _res, next) => {
  assertFeature(req.organization, key);
  next();
};

/** Background work (automation rules, recurring tasks, emails) only runs for organizations whose plan includes it. */
export async function projectHasFeature(projectId, key) {
  const project = await Project.findByPk(projectId, { attributes: ['id', 'organizationId'] });
  if (!project?.organizationId) return true;
  return entitlementsFor(await loadOrganization(project.organizationId)).features[key];
}

export async function usageFor(organizationId) {
  const [members, projects] = await Promise.all([
    OrganizationMember.count({ where: { organizationId, status: 'active' } }),
    Project.count({ where: { organizationId, archivedAt: null } }),
  ]);
  return { members, projects };
}

/** Throws when adding one more person or project would go over the organization's plan. */
export async function assertWithinLimit(organizationId, kind) {
  const organization = await loadOrganization(organizationId);
  const { planName, limits } = entitlementsFor(organization);
  const limit = limits[kind];
  if (limit === null || limit === undefined) return;
  const usage = await usageFor(organizationId);
  if (usage[kind] < limit) return;
  const noun = kind === 'members' ? (limit === 1 ? 'person' : 'people') : limit === 1 ? 'project' : 'projects';
  throw new ApiError(
    403,
    `The ${planName} plan allows up to ${limit} ${noun}. Request an upgrade from Organization settings → Plan.`,
    { code: 'plan_limit', limit: kind },
  );
}

export async function getDefaultPlan() {
  return (await Plan.findOne({ where: { isDefault: true } })) ?? (await Plan.findOne({ order: [['position', 'ASC']] }));
}

/** Collaboration switches added later: plans that already include project chat get them too. */
const CHAT_FEATURE_KEYS = ['directMessages', 'teamChat', 'meetings'];

/** Free workday loop — must stay in sync with DEFAULT_PLANS Free features. */
const FREE_LOOP_FEATURES = ['chat', 'directMessages', 'teamChat', 'meetings', 'calendar'];

/** Free project basics (PM trial) + invite emails — must stay in sync with DEFAULT_PLANS Free features. */
const FREE_PM_FEATURES = ['templates', 'recurringTasks', 'reports', 'emailInvitations'];
const FREE_DEFAULT_MAX_MEMBERS = 10;
const FREE_DEFAULT_MAX_PROJECTS = 5;
/** Previous Free caps; only bump when the plan still has these so super-admin edits are left alone. */
const FREE_LEGACY_MAX_MEMBERS = 5;
const FREE_LEGACY_MAX_PROJECTS = 2;

/**
 * Plans saved before newer switches existed: they keep sending emails, get direct and team chat and meetings when
 * they already include project chat, custom sounds when they include calls or chat, and calendar when they already
 * include meetings, until the super admin changes them.
 */
async function backfillEmailFeatures() {
  for (const plan of await Plan.findAll()) {
    const features = plan.features ?? {};
    const additions = {
      ...Object.fromEntries(EMAIL_FEATURE_KEYS.filter((key) => features[key] === undefined).map((key) => [key, true])),
      ...Object.fromEntries(CHAT_FEATURE_KEYS.filter((key) => features[key] === undefined).map((key) => [key, Boolean(features.chat)])),
      ...(features.customSounds === undefined ? { customSounds: Boolean(features.meetings ?? features.chat) } : {}),
      ...(features.calendar === undefined ? { calendar: Boolean(features.meetings) } : {}),
    };
    if (Object.keys(additions).length) await plan.update({ features: { ...features, ...additions } });
  }
}

/**
 * Existing Free / default plans that still lock the workday loop get chat, standup, messages, meetings and calendar
 * turned on. Super-admin edits that already enabled them are left alone; Pro/Enterprise are untouched.
 */
async function unlockFreeWorkdayLoop() {
  const free =
    (await Plan.findOne({ where: { name: 'Free' } })) ?? (await Plan.findOne({ where: { isDefault: true } }));
  if (!free) return;
  const features = normalizeFeatures(free.features);
  const additions = Object.fromEntries(FREE_LOOP_FEATURES.filter((key) => !features[key]).map((key) => [key, true]));
  if (!Object.keys(additions).length) return;
  await free.update({
    features: { ...features, ...additions },
    description: free.description?.includes('workday')
      ? free.description
      : 'Run the full workday loop: board, standup, chat, messages and meetings.',
  });
  console.info(`[plans] ${free.name} plan now includes the workday loop (${FREE_LOOP_FEATURES.join(', ')})`);
}

/**
 * Free plans that still lack templates / recurring / reports / invitation emails get them, and legacy 5/2 caps
 * move to 10/5. Keeps existing DBs aligned with DEFAULT_PLANS Free without granting Pro automation/AI/planning stack.
 */
async function unlockFreeProjectBasics() {
  const free =
    (await Plan.findOne({ where: { name: 'Free' } })) ?? (await Plan.findOne({ where: { isDefault: true } }));
  if (!free) return;
  // Prefer the named Free plan; only fall back to the default when Free was renamed away.
  if (free.name !== 'Free' && (free.maxMembers === null || free.maxProjects === null)) return;
  const features = normalizeFeatures(free.features);
  const additions = Object.fromEntries(FREE_PM_FEATURES.filter((key) => !features[key]).map((key) => [key, true]));
  const bumpMembers = free.maxMembers === FREE_LEGACY_MAX_MEMBERS;
  const bumpProjects = free.maxProjects === FREE_LEGACY_MAX_PROJECTS;
  if (!Object.keys(additions).length && !bumpMembers && !bumpProjects) return;
  const updates = {
    features: { ...features, ...additions },
    description:
      free.description?.includes('templates') || free.description?.includes('project basics')
        ? free.description
        : 'Workday loop plus project basics: templates, recurring tasks and reports.',
  };
  if (bumpMembers) updates.maxMembers = FREE_DEFAULT_MAX_MEMBERS;
  if (bumpProjects) updates.maxProjects = FREE_DEFAULT_MAX_PROJECTS;
  await free.update(updates);
  console.info(
    `[plans] ${free.name} plan now includes project basics (${FREE_PM_FEATURES.join(', ')}${
      bumpMembers || bumpProjects ? `; limits → ${FREE_DEFAULT_MAX_MEMBERS} people / ${FREE_DEFAULT_MAX_PROJECTS} projects` : ''
    })`,
  );
}

/**
 * Creates the starter plans on first start. Organizations that already exist move to the plan with the most
 * access, so nobody loses a feature they were using.
 */
/** Existing Enterprise plans get the SSO switch when it is introduced. */
async function unlockEnterpriseSso() {
  const enterprise = await Plan.findOne({ where: { name: 'Enterprise' } });
  if (!enterprise) return;
  const features = normalizeFeatures(enterprise.features);
  if (features.sso) return;
  await enterprise.update({ features: { ...features, sso: true } });
  console.info('[plans] Enterprise plan now includes SSO');
}

/** Existing Enterprise plans get SCIM when it is introduced (same tier as SSO). */
async function unlockEnterpriseScim() {
  const enterprise = await Plan.findOne({ where: { name: 'Enterprise' } });
  if (!enterprise) return;
  const features = normalizeFeatures(enterprise.features);
  if (features.scim) return;
  await enterprise.update({ features: { ...features, scim: true } });
  console.info('[plans] Enterprise plan now includes SCIM');
}

/**
 * Pro / Enterprise plans that already include templates get custom fields when the switch is introduced.
 * Skip Free/default — Free may include templates without custom fields.
 */
async function unlockCustomFields() {
  for (const plan of await Plan.findAll()) {
    if (plan.name === 'Free') continue;
    const features = normalizeFeatures(plan.features);
    if (features.customFields || !features.templates) continue;
    await plan.update({ features: { ...features, customFields: true } });
    console.info(`[plans] ${plan.name} plan now includes custom fields`);
  }
}

/** Plans that already include custom fields also get custom roles when the switch is introduced. */
async function unlockCustomRoles() {
  for (const plan of await Plan.findAll()) {
    if (plan.name === 'Free') continue;
    const features = normalizeFeatures(plan.features);
    if (features.customRoles || !features.customFields) continue;
    await plan.update({ features: { ...features, customRoles: true } });
    console.info(`[plans] ${plan.name} plan now includes custom roles`);
  }
}

/**
 * Plans that already include reports also get the roadmap timeline when the switch is introduced.
 * Skip Free — Free may include reports for PM trial without the Pro planning stack.
 */
async function unlockRoadmap() {
  for (const plan of await Plan.findAll()) {
    if (plan.name === 'Free') continue;
    const features = normalizeFeatures(plan.features);
    if (features.roadmap || !features.reports) continue;
    await plan.update({ features: { ...features, roadmap: true } });
    console.info(`[plans] ${plan.name} plan now includes roadmap`);
  }
}

/** Plans that already include roadmap also get goals/OKRs when the switch is introduced. */
async function unlockGoals() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.goals || !features.roadmap) continue;
    await plan.update({ features: { ...features, goals: true } });
    console.info(`[plans] ${plan.name} plan now includes goals`);
  }
}

/** Plans that already include goals also get the multi-project portfolio when the switch is introduced. */
async function unlockPortfolio() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.portfolio || !features.goals) continue;
    await plan.update({ features: { ...features, portfolio: true } });
    console.info(`[plans] ${plan.name} plan now includes portfolio`);
  }
}

/** Plans that already include automations also get Slack/Teams channel notifications. */
async function unlockChannelNotifications() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.channelNotifications || !features.automations) continue;
    await plan.update({ features: { ...features, channelNotifications: true } });
    console.info(`[plans] ${plan.name} plan now includes Slack & Teams notifications`);
  }
}

/** Plans that already include channel notifications (or automations) also get GitHub/GitLab URL links. */
async function unlockVcsLinks() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.vcsLinks || !(features.channelNotifications || features.automations)) continue;
    await plan.update({ features: { ...features, vcsLinks: true } });
    console.info(`[plans] ${plan.name} plan now includes GitHub & GitLab links`);
  }
}

/** Plans that already include automations also get outbound HTTPS webhooks. */
async function unlockWebhooks() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.webhooks || !features.automations) continue;
    await plan.update({ features: { ...features, webhooks: true } });
    console.info(`[plans] ${plan.name} plan now includes outbound webhooks`);
  }
}

/** Plans that already include webhooks (or automations) also get workspace embed. */
async function unlockEmbedWorkspace() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.embedWorkspace || !(features.webhooks || features.automations)) continue;
    await plan.update({ features: { ...features, embedWorkspace: true } });
    console.info(`[plans] ${plan.name} plan now includes workspace embed`);
  }
}

/** Plans that already include goals also get the shared wiki. */
async function unlockWiki() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.wiki || !features.goals) continue;
    await plan.update({ features: { ...features, wiki: true } });
    console.info(`[plans] ${plan.name} plan now includes shared docs & wiki`);
  }
}

/** Plans that already include roadmap also get releases & versions. */
async function unlockReleases() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.releases || !features.roadmap) continue;
    await plan.update({ features: { ...features, releases: true } });
    console.info(`[plans] ${plan.name} plan now includes releases & versions`);
  }
}

/**
 * Pro-tier plans (automations) also get guest board/issue share links.
 * Reports alone is not enough — Free includes reports without public share.
 */
async function unlockPublicShare() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.publicShare || !features.automations) continue;
    await plan.update({ features: { ...features, publicShare: true } });
    console.info(`[plans] ${plan.name} plan now includes public share links`);
  }
}

/** Plans that already include public share (or automations) also get request forms. */
async function unlockIntakeForms() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if (features.intakeForms || !(features.publicShare || features.automations)) continue;
    await plan.update({ features: { ...features, intakeForms: true } });
    console.info(`[plans] ${plan.name} plan now includes request forms`);
  }
}

/** Plans that already include goals (Pro and above) also get attendance and timesheets when the switches are introduced. */
async function unlockAttendanceAndTimesheets() {
  for (const plan of await Plan.findAll()) {
    const features = normalizeFeatures(plan.features);
    if ((features.attendance && features.timesheets) || !features.goals) continue;
    await plan.update({ features: { ...features, attendance: true, timesheets: true } });
    console.info(`[plans] ${plan.name} plan now includes attendance and timesheets`);
  }
}

export async function ensureDefaultPlans() {
  if (await Plan.count()) {
    await backfillEmailFeatures();
    await unlockFreeWorkdayLoop();
    await unlockFreeProjectBasics();
    await unlockEnterpriseSso();
    await unlockEnterpriseScim();
    await unlockCustomFields();
    await unlockCustomRoles();
    await unlockRoadmap();
    await unlockGoals();
    await unlockPortfolio();
    await unlockChannelNotifications();
    await unlockVcsLinks();
    await unlockWebhooks();
    await unlockEmbedWorkspace();
    await unlockWiki();
    await unlockReleases();
    await unlockPublicShare();
    await unlockIntakeForms();
    await unlockAttendanceAndTimesheets();
    return;
  }
  const plans = await Plan.bulkCreate(DEFAULT_PLANS);
  const fullAccess = plans.find((plan) => plan.maxMembers === null && plan.maxProjects === null) ?? plans.at(-1);
  const [moved] = await Organization.update({ planId: fullAccess.id }, { where: { planId: null } });
  console.info(`[plans] created ${plans.length} starter plans${moved ? `; ${moved} existing organizations moved to ${fullAccess.name}` : ''}`);
}

// --- Super admin ---------------------------------------------------------------

const toPlan = (plan, organizationCount = 0) => ({
  id: plan.id,
  name: plan.name,
  description: plan.description,
  priceLabel: plan.priceLabel,
  maxMembers: plan.maxMembers,
  maxProjects: plan.maxProjects,
  features: normalizeFeatures(plan.features),
  isDefault: plan.isDefault,
  position: plan.position,
  organizationCount,
});

export async function listPlans() {
  const [plans, organizations] = await Promise.all([
    Plan.findAll({ order: [['position', 'ASC'], ['createdAt', 'ASC']] }),
    Organization.findAll({ attributes: ['planId'], raw: true }),
  ]);
  return plans.map((plan) => toPlan(plan, organizations.filter((row) => row.planId === plan.id).length));
}

async function planWithCount(plan) {
  return toPlan(plan, await Organization.count({ where: { planId: plan.id } }));
}

async function clearOtherDefaults(planId) {
  const others = await Plan.findAll({ where: { isDefault: true } });
  for (const other of others) if (other.id !== planId) await other.update({ isDefault: false });
}

export async function createPlan(input) {
  const position = ((await Plan.max('position')) ?? -1) + 1;
  const plan = await Plan.create({ ...input, features: normalizeFeatures(input.features), position });
  if (plan.isDefault) await clearOtherDefaults(plan.id);
  return planWithCount(plan);
}

export async function updatePlan(planId, changes) {
  const plan = await Plan.findByPk(planId);
  if (!plan) throw ApiError.notFound('Plan not found');
  if (changes.isDefault === false && plan.isDefault) throw ApiError.badRequest('Make another plan the default first');
  const updates = { ...changes };
  if (changes.features) updates.features = normalizeFeatures({ ...plan.features, ...changes.features });
  await plan.update(updates);
  if (plan.isDefault) await clearOtherDefaults(plan.id);
  return planWithCount(plan);
}

export async function deletePlan(planId) {
  const plan = await Plan.findByPk(planId);
  if (!plan) throw ApiError.notFound('Plan not found');
  if (plan.isDefault) throw ApiError.badRequest('The default plan cannot be deleted. Make another plan the default first.');
  if ((await Plan.count()) <= 1) throw ApiError.badRequest('The last plan cannot be deleted.');
  const inUse = await Organization.count({ where: { planId } });
  if (inUse) throw ApiError.badRequest(`${inUse} organization${inUse === 1 ? ' is' : 's are'} on this plan. Move them to another plan first.`);
  await plan.destroy();
}

/** Moves an organization to another plan; returns it with its plan loaded. */
export async function setOrganizationPlan(organizationId, planId, { actorId = null } = {}) {
  const [organization, plan] = await Promise.all([
    Organization.findByPk(organizationId, { include: [{ model: Plan, as: 'plan' }] }),
    Plan.findByPk(planId),
  ]);
  if (!organization) throw ApiError.notFound('Organization not found');
  if (!plan) throw ApiError.notFound('Plan not found');
  const previousPlan = organization.plan;
  // Fulfilling a plan change also clears any pending upgrade request from the org.
  await organization.update({
    planId,
    featureOverrides: cleanOverrides(organization.featureOverrides, plan),
    upgradeRequest: null,
  });
  const { logWorkspaceAction } = await import('../workspace/workspace-audit.service.js');
  await logWorkspaceAction({
    organizationId,
    actorId,
    action: 'plan.changed',
    targetType: 'organization',
    targetId: organizationId,
    meta: {
      fromPlanId: previousPlan?.id ?? null,
      fromPlanName: previousPlan?.name ?? null,
      toPlanId: plan.id,
      toPlanName: plan.name,
    },
  });
  return loadOrganization(organizationId);
}

/**
 * Sets the features this organization gets beyond or instead of its plan: `true` turns one on, `false` turns it off
 * and `null` follows the plan again. Returns the organization with its plan loaded.
 */
export async function setOrganizationFeatures(organizationId, changes) {
  const organization = await loadOrganization(organizationId);
  if (!organization) throw ApiError.notFound('Organization not found');
  const next = { ...(organization.featureOverrides ?? {}) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  await organization.update({ featureOverrides: cleanOverrides(next, organization.plan) });
  return loadOrganization(organizationId);
}

/** The plan's own switches and this organization's changes to them, for the super admin. */
export function featureSettingsFor(organization) {
  return { plan: planFeatures(organization.plan), overrides: cleanOverrides(organization.featureOverrides, organization.plan) };
}
