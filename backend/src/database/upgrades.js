import { DataTypes, QueryTypes } from 'sequelize';
import { config } from '../config/index.js';
import { slugify as toSlug } from '../shared/utils/ids.js';
import { sequelize } from './connection.js';

/** Columns added after a table was first created; `sync()` without alter does not add them. */
const ADDED_COLUMNS = [
  { table: 'users', column: 'avatar_url', definition: { type: DataTypes.STRING(255), allowNull: true } },
  { table: 'users', column: 'last_organization_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'projects', column: 'organization_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'organizations', column: 'logo_url', definition: { type: DataTypes.STRING(255), allowNull: true } },
  // Organizations that existed before approvals were introduced keep working.
  { table: 'organizations', column: 'status', definition: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'approved' } },
  { table: 'organizations', column: 'reviewed_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'organizations', column: 'reviewed_by_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'organizations', column: 'rejection_reason', definition: { type: DataTypes.STRING(500), allowNull: true } },
  { table: 'organizations', column: 'plan_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'organizations', column: 'feature_overrides', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'upgrade_request', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'projects', column: 'team_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'project_members', column: 'via_team', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'users', column: 'about', definition: { type: DataTypes.TEXT, allowNull: true } },
  { table: 'users', column: 'location', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'users', column: 'phone', definition: { type: DataTypes.STRING(40), allowNull: true } },
  { table: 'users', column: 'skills', definition: { type: DataTypes.JSON, allowNull: false, defaultValue: [] } },
  { table: 'organizations', column: 'support_disappear_hours', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'support_messages', column: 'kind', definition: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'message' } },
  { table: 'support_messages', column: 'deleted_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'support_messages', column: 'expires_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'support_messages', column: 'edited_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'support_messages', column: 'hidden_for', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'support_cleared_at', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'brand_color', definition: { type: DataTypes.STRING(20), allowNull: true } },
  { table: 'organizations', column: 'brand_brightness', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'calendar_events', column: 'meeting_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'calendar_events', column: 'issue_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'meetings', column: 'context_type', definition: { type: DataTypes.STRING(12), allowNull: true } },
  { table: 'meetings', column: 'context_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'meetings', column: 'recurrence', definition: { type: DataTypes.STRING(10), allowNull: true } },
  { table: 'meetings', column: 'series_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'meetings', column: 'continued', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'meetings', column: 'guest_token', definition: { type: DataTypes.STRING(64), allowNull: true } },
  { table: 'meetings', column: 'whiteboard', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'users', column: 'presence_status', definition: { type: DataTypes.STRING(10), allowNull: true } },
  { table: 'users', column: 'digest_sent_on', definition: { type: DataTypes.STRING(10), allowNull: true } },
  { table: 'users', column: 'token_version', definition: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 } },
  { table: 'users', column: 'must_change_password', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'users', column: 'mfa_enabled', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'users', column: 'mfa_secret', definition: { type: DataTypes.TEXT, allowNull: true } },
  { table: 'users', column: 'mfa_recovery_codes', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'meetings', column: 'reminded_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'meetings', column: 'summary', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'meetings', column: 'lobby', definition: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'guests' } },
  { table: 'meetings', column: 'dial_in_pin', definition: { type: DataTypes.STRING(12), allowNull: true } },
  { table: 'meetings', column: 'sip_rule_id', definition: { type: DataTypes.STRING(80), allowNull: true } },
  { table: 'meeting_participants', column: 'response', definition: { type: DataTypes.STRING(12), allowNull: true } },
  { table: 'meeting_chat_messages', column: 'attachment', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'meetings', column: 'followup_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'meetings', column: 'recap_sent_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'meeting_questions', column: 'answer', definition: { type: DataTypes.TEXT, allowNull: true } },
  { table: 'attendance_records', column: 'check_in_ip', definition: { type: DataTypes.STRING(64), allowNull: true } },
  { table: 'attendance_records', column: 'check_out_ip', definition: { type: DataTypes.STRING(64), allowNull: true } },
  { table: 'attendance_records', column: 'check_in_lat', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'attendance_records', column: 'check_in_lng', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'attendance_records', column: 'check_in_accuracy', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'attendance_records', column: 'check_out_lat', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'attendance_records', column: 'check_out_lng', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'attendance_records', column: 'check_out_accuracy', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'attendance_records', column: 'late_reason', definition: { type: DataTypes.STRING(500), allowNull: true } },
  { table: 'attendance_records', column: 'late_reason_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'attendance_records', column: 'late_reason_status', definition: { type: DataTypes.STRING(16), allowNull: true } },
  { table: 'attendance_records', column: 'late_reason_reviewed_by_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'attendance_records', column: 'late_reason_reviewed_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'attendance_records', column: 'late_reason_review_note', definition: { type: DataTypes.STRING(500), allowNull: true } },
  { table: 'conversation_messages', column: 'edited_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'conversation_members', column: 'cleared_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'meetings', column: 'kind', definition: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'meeting' } },
  { table: 'support_messages', column: 'recording', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'conversations', column: 'channel_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'conversation_messages', column: 'parent_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'conversation_messages', column: 'subject', definition: { type: DataTypes.STRING(150), allowNull: true } },
  { table: 'conversation_messages', column: 'pinned_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'conversation_messages', column: 'pinned_by_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'conversation_messages', column: 'important', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'conversation_members', column: 'muted_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'conversation_members', column: 'notify_level', definition: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'all' } },
  /** Real open for retention metrics (workday nudges); mark-all-read must not set this. */
  { table: 'notifications', column: 'clicked_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'saved_filters', column: 'is_default', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'saved_filters', column: 'surface', definition: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'issues' } },
  { table: 'chat_messages', column: 'parent_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'automation_rules', column: 'recent_runs', definition: { type: DataTypes.JSON, allowNull: false, defaultValue: [] } },
  { table: 'organizations', column: 'require_mfa', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'organizations', column: 'stripe_customer_id', definition: { type: DataTypes.STRING(80), allowNull: true } },
  { table: 'organizations', column: 'stripe_subscription_id', definition: { type: DataTypes.STRING(80), allowNull: true } },
  { table: 'organizations', column: 'billed_seats', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'organizations', column: 'sso', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'channel_notifications', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'github_webhook', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'gitlab_webhook', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'goals', column: 'parent_goal_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'users', column: 'google_subject', definition: { type: DataTypes.STRING(120), allowNull: true } },
  { table: 'users', column: 'microsoft_subject', definition: { type: DataTypes.STRING(120), allowNull: true } },
  { table: 'users', column: 'oidc_subject', definition: { type: DataTypes.STRING(255), allowNull: true } },
  { table: 'organization_members', column: 'custom_role_id', definition: { type: DataTypes.UUID, allowNull: true } },
  {
    table: 'workflow_transition_rules',
    column: 'allowed_roles',
    definition: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  },
  { table: 'workspace_settings', column: 'legal', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'workspace_settings', column: 'pricing', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'showcase_portraits', column: 'role', definition: { type: DataTypes.STRING(80), allowNull: false, defaultValue: '' } },
  { table: 'showcase_portraits', column: 'feedback', definition: { type: DataTypes.STRING(280), allowNull: false, defaultValue: '' } },
  { table: 'organizations', column: 'retention', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'invite_policy', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'capacity', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'ai_grounding', definition: { type: DataTypes.JSON, allowNull: true } },
  { table: 'organizations', column: 'embed_session_expires_in', definition: { type: DataTypes.STRING(10), allowNull: true } },
  { table: 'embed_apps', column: 'session_version', definition: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 } },
  { table: 'comments', column: 'parent_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'comments', column: 'guest_author_name', definition: { type: DataTypes.STRING(80), allowNull: true } },
  { table: 'share_links', column: 'password_hash', definition: { type: DataTypes.STRING, allowNull: true } },
  { table: 'share_links', column: 'expires_at', definition: { type: DataTypes.DATE, allowNull: true } },
  {
    table: 'share_links',
    column: 'guest_comments_enabled',
    definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  { table: 'wiki_pages', column: 'parent_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'wiki_pages', column: 'kind', definition: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'page' } },
  { table: 'wiki_pages', column: 'position', definition: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 } },
  { table: 'attachments', column: 'comment_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'attachments', column: 'thumb_storage_key', definition: { type: DataTypes.STRING(255), allowNull: true } },
  { table: 'issues', column: 'component_id', definition: { type: DataTypes.UUID, allowNull: true } },
  // Where each listed session signed in from (Settings → Security → Sessions).
  { table: 'user_sessions', column: 'public_ip', definition: { type: DataTypes.STRING(80), allowNull: true } },
  { table: 'user_sessions', column: 'city', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'region', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'country', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'country_code', definition: { type: DataTypes.STRING(2), allowNull: true } },
  { table: 'user_sessions', column: 'timezone', definition: { type: DataTypes.STRING(60), allowNull: true } },
  { table: 'user_sessions', column: 'isp', definition: { type: DataTypes.STRING(160), allowNull: true } },
  { table: 'user_sessions', column: 'geo_checked_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'user_sessions', column: 'region_code', definition: { type: DataTypes.STRING(16), allowNull: true } },
  { table: 'user_sessions', column: 'continent', definition: { type: DataTypes.STRING(40), allowNull: true } },
  { table: 'user_sessions', column: 'postal', definition: { type: DataTypes.STRING(20), allowNull: true } },
  { table: 'user_sessions', column: 'latitude', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'user_sessions', column: 'longitude', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'user_sessions', column: 'network_org', definition: { type: DataTypes.STRING(160), allowNull: true } },
  { table: 'user_sessions', column: 'asn', definition: { type: DataTypes.STRING(20), allowNull: true } },
  { table: 'user_sessions', column: 'device_location_status', definition: { type: DataTypes.STRING(16), allowNull: true } },
  { table: 'user_sessions', column: 'device_latitude', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'user_sessions', column: 'device_longitude', definition: { type: DataTypes.DOUBLE, allowNull: true } },
  { table: 'user_sessions', column: 'device_accuracy', definition: { type: DataTypes.INTEGER, allowNull: true } },
  { table: 'user_sessions', column: 'device_place', definition: { type: DataTypes.STRING(300), allowNull: true } },
  { table: 'user_sessions', column: 'device_street', definition: { type: DataTypes.STRING(160), allowNull: true } },
  { table: 'user_sessions', column: 'device_locality', definition: { type: DataTypes.STRING(120), allowNull: true } },
  { table: 'user_sessions', column: 'device_city', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'device_region', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'device_postal', definition: { type: DataTypes.STRING(20), allowNull: true } },
  { table: 'user_sessions', column: 'device_country', definition: { type: DataTypes.STRING(100), allowNull: true } },
  { table: 'user_sessions', column: 'device_country_code', definition: { type: DataTypes.STRING(2), allowNull: true } },
  { table: 'user_sessions', column: 'device_located_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'user_sessions', column: 'device_place_checked_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'organizations', column: 'people_label', definition: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'People' } },
  { table: 'hr_settings', column: 'annual_paid_leave_days', definition: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 18 } },
  { table: 'secret_santa_games', column: 'email_members', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'secret_santa_participants', column: 'confirmed_at', definition: { type: DataTypes.DATE, allowNull: true } },
  { table: 'calendar_events', column: 'secret_santa_season_id', definition: { type: DataTypes.UUID, allowNull: true } },
  { table: 'secret_santa_seasons', column: 'email_members', definition: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
];

/** Single-column unique constraints that became scoped to an organization. */
const DROPPED_UNIQUE = [
  { table: 'projects', column: 'key' },
  { table: 'issues', column: 'key' },
];

async function dropUniqueConstraint(table, column) {
  if (sequelize.getDialect() !== 'postgres') return;
  const rows = await sequelize.query(
    `SELECT con.conname AS name
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
       JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
      WHERE rel.relname = :table AND con.contype = 'u' AND att.attname = :column AND array_length(con.conkey, 1) = 1`,
    { replacements: { table, column }, type: QueryTypes.SELECT },
  );
  for (const { name } of rows) {
    await sequelize.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
    console.info(`[db] dropped unique constraint ${name}`);
  }
}

/**
 * Indexes for the queries that run most (lists ordered by time, counts per project…) and the uniqueness of task
 * numbers within a project. `IF NOT EXISTS` works on PostgreSQL and SQLite; existing duplicates are reported, not fatal.
 */
const INDEXES = [
  { name: 'issues_project_number_unique', table: 'issues', columns: ['project_id', 'number'], unique: true },
  { name: 'issues_project_position', table: 'issues', columns: ['project_id', 'position'] },
  { name: 'activities_project_created', table: 'activities', columns: ['project_id', 'created_at'] },
  { name: 'notifications_user_created', table: 'notifications', columns: ['user_id', 'created_at'] },
  { name: 'work_logs_logged_at', table: 'work_logs', columns: ['logged_at'] },
  { name: 'comments_created_at', table: 'comments', columns: ['created_at'] },
  { name: 'issue_watchers_user', table: 'issue_watchers', columns: ['user_id'] },
  { name: 'issue_labels_label', table: 'issue_labels', columns: ['label_id'] },
  { name: 'issues_component', table: 'issues', columns: ['component_id'] },
  { name: 'conversation_messages_conversation_created', table: 'conversation_messages', columns: ['conversation_id', 'created_at'] },
];

/** Expression GIN indexes for global search (Postgres FTS). Table-qualified columns, no model alias. */
const FTS_GIN_INDEXES = [
  {
    name: 'issues_fts_gin',
    sql: `CREATE INDEX IF NOT EXISTS "issues_fts_gin" ON "issues" USING gin (
      (setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(key, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(description, '')), 'B'))
    )`,
  },
  {
    name: 'wiki_pages_fts_gin',
    sql: `CREATE INDEX IF NOT EXISTS "wiki_pages_fts_gin" ON "wiki_pages" USING gin (
      (setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(body, '')), 'B'))
    )`,
  },
  {
    name: 'conversation_messages_fts_gin',
    sql: `CREATE INDEX IF NOT EXISTS "conversation_messages_fts_gin" ON "conversation_messages" USING gin (
      (setweight(to_tsvector('english', coalesce(subject, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(body, '')), 'B'))
    )`,
  },
  {
    name: 'chat_messages_fts_gin',
    sql: `CREATE INDEX IF NOT EXISTS "chat_messages_fts_gin" ON "chat_messages" USING gin (
      (to_tsvector('english', coalesce(body, '')))
    )`,
  },
  {
    name: 'projects_fts_gin',
    sql: `CREATE INDEX IF NOT EXISTS "projects_fts_gin" ON "projects" USING gin (
      (setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(key, '')), 'A'))
    )`,
  },
];

export async function applyIndexUpgrades() {
  for (const { name, table, columns, unique } of INDEXES) {
    try {
      await sequelize.query(`CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS "${name}" ON "${table}" (${columns.map((column) => `"${column}"`).join(', ')})`);
    } catch (error) {
      console.warn(`[db] could not create index ${name}: ${error.message}`);
    }
  }

  if (sequelize.getDialect() !== 'postgres') return;
  for (const { name, sql } of FTS_GIN_INDEXES) {
    try {
      await sequelize.query(sql);
    } catch (error) {
      console.warn(`[db] could not create FTS index ${name}: ${error.message}`);
    }
  }
}

/** Idempotent, additive schema changes for existing databases. Runs before `sync()` so new indexes find their columns. */
export async function applySchemaUpgrades() {
  const queryInterface = sequelize.getQueryInterface();
  for (const { table, column, definition } of ADDED_COLUMNS) {
    const description = await queryInterface.describeTable(table).catch(() => null);
    if (description && !description[column]) {
      await queryInterface.addColumn(table, column, definition);
      console.info(`[db] added column ${table}.${column}`);
    }
  }
  for (const { table, column } of DROPPED_UNIQUE) {
    const description = await queryInterface.describeTable(table).catch(() => null);
    if (description) await dropUniqueConstraint(table, column);
  }

  // Existing mutes become "mentions only" once notify_level exists.
  const members = await queryInterface.describeTable('conversation_members').catch(() => null);
  if (members?.notify_level && members?.muted_at) {
    await sequelize.query(
      `UPDATE conversation_members SET notify_level = 'mentions' WHERE muted_at IS NOT NULL AND (notify_level IS NULL OR notify_level = 'all')`,
    );
  }
}

const slugify = (value) => toSlug(value, 'workspace');

/**
 * Moves data from the single-workspace era into organizations: one organization is created from the old
 * workspace settings, existing people join it with their old role, and every project is placed in it.
 * Afterwards it only repairs gaps (projects without an organization, project members outside the organization).
 */
export async function applyDataUpgrades() {
  const { Organization, OrganizationMember, Project, ProjectMember, User, WorkspaceSetting } = await import('./models.js');

  // Sample projects made before they were marked as such get the mark, so they can be deleted in one click too.
  for (const sample of await Project.findAll({ where: { name: 'Sample: Website launch' } })) {
    if (sample.key.startsWith('DEMO') && !sample.settings?.isSample) await sample.update({ settings: { ...sample.settings, isSample: true } });
  }

  const orphanProjects = await Project.count({ where: { organizationId: null } });
  let defaultOrganization = null;
  if (orphanProjects || !(await Organization.count())) {
    // The portal's super admin approves organizations and never needs one, so on a fresh install it must not trigger this migration.
    const users = (await User.findAll({ attributes: ['id', 'email', 'workspaceRole', 'lastOrganizationId'] })).filter(
      (user) => user.email.toLowerCase() !== config.superAdmin.email,
    );
    if (!users.length && !orphanProjects) return;
    defaultOrganization = await Organization.findOne({ order: [['createdAt', 'ASC']] });
    if (!defaultOrganization) {
      const settings = await WorkspaceSetting.findByPk(1).catch(() => null);
      const name = settings?.name ?? 'Vector';
      defaultOrganization = await Organization.create({ name, slug: slugify(name), defaultMode: settings?.defaultMode ?? 'system', status: 'approved' });
      await OrganizationMember.bulkCreate(
        users.map((user) => ({ organizationId: defaultOrganization.id, userId: user.id, role: user.workspaceRole === 'admin' ? 'admin' : 'member' })),
        { ignoreDuplicates: true },
      );
      await User.update({ lastOrganizationId: defaultOrganization.id }, { where: { lastOrganizationId: null } });
      console.info(`[db] created organization "${name}" for ${users.length} existing people`);
    }
    await Project.update({ organizationId: defaultOrganization.id }, { where: { organizationId: null } });
  }

  // Everyone in a project must belong to that project's organization.
  const [projects, projectMembers, orgMembers] = await Promise.all([
    Project.findAll({ attributes: ['id', 'organizationId'], raw: true }),
    ProjectMember.findAll({ attributes: ['projectId', 'userId'], raw: true }),
    OrganizationMember.findAll({ attributes: ['organizationId', 'userId'], raw: true }),
  ]);
  const orgOf = new Map(projects.map((project) => [project.id, project.organizationId]));
  const existing = new Set(orgMembers.map((member) => `${member.organizationId}:${member.userId}`));
  const missing = new Map();
  for (const member of projectMembers) {
    const organizationId = orgOf.get(member.projectId);
    const key = `${organizationId}:${member.userId}`;
    if (organizationId && !existing.has(key)) missing.set(key, { organizationId, userId: member.userId, role: 'member' });
  }
  if (missing.size) {
    await OrganizationMember.bulkCreate([...missing.values()], { ignoreDuplicates: true });
    console.info(`[db] added ${missing.size} project members to their organizations`);
  }
}
