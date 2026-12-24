import { config } from '../../config/index.js';

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export const appUrl = (path = '/') => `${config.clientUrl.split(',')[0].replace(/\/$/, '')}${path}`;
/** Where a newly invited person sets up their account; also shown to admins when the plan leaves invitation emails out. */
export const inviteLinkFor = (token) => appUrl(`/accept-invite?token=${token}`);
/** Public workday / invite preview — see the loop without accepting yet. */
export const workdayPreviewLinkFor = (slug) =>
  slug ? appUrl(`/workday?org=${encodeURIComponent(slug)}`) : appUrl('/workday');

/** Mail clients fetch images through their own servers, so images on a local address would show as broken. */
const isPublicAppUrl = () => !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(appUrl());
const canLoadImages = () => isPublicAppUrl();

const FONT = "'Segoe UI',-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif";
const BRAND = '#4f46e5';
/** Same palette and pick as the organization tiles in the app's switcher. */
const TILE_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6'];
const tileColor = (seed) => TILE_COLORS[[...String(seed)].reduce((total, char) => total + char.charCodeAt(0), 0) % TILE_COLORS.length];

const PROJECT_ROLE_DETAILS = {
  admin: { label: 'Admin', description: 'Manage the project, its people and settings' },
  member: { label: 'Member', description: 'Create, update and comment on work' },
  viewer: { label: 'Viewer', description: 'See work and leave comments' },
};
const ORGANIZATION_ROLE_DETAILS = {
  admin: { label: 'Admin', description: 'Manage the organization, its people and settings' },
  member: { label: 'Member', description: 'Join projects and work with the team' },
};
const PROJECT_TYPES = { scrum: 'Scrum', kanban: 'Kanban' };

const addressOf = (slug) => appUrl(`/${slug}`).replace(/^https?:\/\//, '');

/** The organization's logo when mail clients can load it, otherwise a coloured tile with its initials. */
function brandTile({ name, slug, logoUrl, initials, color }) {
  const size = 40;
  if (logoUrl && canLoadImages()) {
    // Height only, so a wide wordmark keeps its proportions instead of being squeezed into a square.
    return `<img src="${escapeHtml(appUrl(logoUrl))}" height="${size}" alt="${escapeHtml(name)}" style="display:block;height:${size}px;width:auto;max-width:200px;border:1px solid #e4e4e7;border-radius:10px;background:#ffffff;padding:2px" />`;
  }
  const background = color ?? tileColor(slug ?? name);
  const text = initials ?? (String(name).trim().slice(0, 2).toUpperCase() || 'V');
  return `<table cellpadding="0" cellspacing="0" role="presentation"><tr><td width="${size}" height="${size}" align="center" valign="middle" bgcolor="${background}" style="width:${size}px;height:${size}px;border-radius:10px;background:${background};color:#ffffff;font-family:${FONT};font-size:15px;font-weight:700;letter-spacing:0.5px">${escapeHtml(text)}</td></tr></table>`;
}

function detailsCard(rows) {
  if (!rows?.length) return '';
  const body = rows
    .map(
      ({ label, value, hint }, index) => `<tr>
        <td valign="top" style="padding:12px 16px;${index ? 'border-top:1px solid #ececf1;' : ''}width:120px;font-size:13px;color:#71717a">${escapeHtml(label)}</td>
        <td valign="top" style="padding:12px 16px;${index ? 'border-top:1px solid #ececf1;' : ''}font-size:14px;color:#18181b">
          <div style="font-weight:600">${value}</div>
          ${hint ? `<div style="margin-top:2px;font-size:12px;color:#71717a">${escapeHtml(hint)}</div>` : ''}
        </td>
      </tr>`,
    )
    .join('');
  return `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:24px 0 4px;border:1px solid #e4e4e7;border-radius:12px;background:#fafafb;border-collapse:separate">${body}</table>`;
}

function actionButton(label, url) {
  if (!url) return '';
  return `<table cellpadding="0" cellspacing="0" role="presentation" style="margin:28px 0 0"><tr>
    <td bgcolor="${BRAND}" style="border-radius:10px;background:${BRAND}">
      <a href="${url}" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(label)} &rarr;</a>
    </td>
  </tr></table>
  <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#71717a">Button not working? Paste this link into your browser:<br /><a href="${url}" style="color:${BRAND};word-break:break-all">${escapeHtml(url)}</a></p>`;
}

function secondaryLink(label, url) {
  if (!url || !label) return '';
  return `<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#3f3f46">
    Prefer a peek first?
    <a href="${url}" style="color:${BRAND};font-weight:600;text-decoration:underline">${escapeHtml(label)}</a>
    — standup → tasks → meetings → messages, no signup required.
  </p>`;
}

/**
 * Shared email shell: a brand header (the organization when there is one), an optional eyebrow and details card,
 * one call to action and a footer. `intro`, `note` and detail values are trusted HTML; everything else is escaped.
 */
function renderLayout({
  preheader,
  brand,
  eyebrow,
  heading,
  intro,
  details,
  actionLabel,
  actionUrl,
  secondaryLabel,
  secondaryUrl,
  note,
  footer,
}) {
  const header = brand ?? { name: 'Vector', logoUrl: '/pwa-64x64.png', initials: 'V', color: BRAND };
  const subtitle = brand?.slug ? addressOf(brand.slug) : brand ? 'on Vector' : 'Work management';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="color-scheme" content="light" /><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f7;font-family:${FONT};color:#18181b;-webkit-font-smoothing:antialiased">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(preheader)}</div>` : ''}
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#f4f4f7"><tr><td align="center" style="padding:40px 16px">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px">
      <tr><td style="padding:0 4px 18px">
        <table cellpadding="0" cellspacing="0" role="presentation"><tr>
          <td valign="middle">${brandTile(header)}</td>
          <td valign="middle" style="padding-left:12px">
            <div style="font-size:16px;font-weight:700;color:#18181b;line-height:1.2">${escapeHtml(header.name)}</div>
            <div style="font-size:12px;color:#71717a;line-height:1.4">${escapeHtml(subtitle)}</div>
          </td>
        </tr></table>
      </td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden">
        <div style="height:4px;background:${BRAND};background-image:linear-gradient(90deg,#6366f1,#8b5cf6,#ec4899);font-size:0;line-height:0">&nbsp;</div>
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td style="padding:36px 36px 32px">
          ${eyebrow ? `<div style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${BRAND}">${escapeHtml(eyebrow)}</div>` : ''}
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;font-weight:700;color:#18181b">${escapeHtml(heading)}</h1>
          <div style="font-size:15px;line-height:1.65;color:#3f3f46">${intro}</div>
          ${detailsCard(details)}
          ${actionButton(actionLabel, actionUrl)}
          ${secondaryLink(secondaryLabel, secondaryUrl)}
          ${note ? `<div style="margin:28px 0 0;padding:14px 16px;border-radius:10px;background:#eef2ff;font-size:13px;line-height:1.6;color:#3730a3">${note}</div>` : ''}
        </td></tr></table>
      </td></tr>
      <tr><td align="center" style="padding:22px 24px 0;font-size:12px;line-height:1.6;color:#a1a1aa">
        ${escapeHtml(footer ?? 'You received this email because of your activity in Vector.')}<br />
        Sent by <a href="${appUrl('/')}" style="color:#71717a;text-decoration:underline">Vector</a> &middot; work management for teams
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

const inviterLine = ({ inviterName, inviterEmail }) =>
  `${escapeHtml(inviterName)}${inviterEmail ? `<div style="margin-top:2px;font-size:12px;font-weight:400;color:#71717a">${escapeHtml(inviterEmail)}</div>` : ''}`;

const organizationLine = (organization) =>
  `${escapeHtml(organization.name)}${organization.slug ? `<div style="margin-top:2px;font-size:12px;font-weight:400;color:#71717a">${escapeHtml(addressOf(organization.slug))}</div>` : ''}`;

const projectLine = (project) =>
  `${escapeHtml(project.name)}${project.key ? ` <span style="font-weight:500;color:#71717a">&middot; ${escapeHtml(project.key)}${PROJECT_TYPES[project.type] ? ` &middot; ${PROJECT_TYPES[project.type]}` : ''}</span>` : ''}`;

const roleRow = (details, role) => {
  const entry = details[role] ?? details.member;
  return { label: 'Your role', value: escapeHtml(entry.label), hint: entry.description };
};

const invitationFooter = (email, inviterName) =>
  `This invitation was sent to ${email} by ${inviterName}. If you were not expecting it, you can safely ignore this email.`;

/** A new person invited to a project (and with it, the project's organization). */
export const inviteEmail = ({ inviterName, inviterEmail, organization, project, role = 'member', email, token }) => ({
  subject: `${inviterName} invited you to ${project.name} in ${organization.name}`,
  html: renderLayout({
    preheader: `Join ${project.name} — accept to Start my day with the ${organization.name} team on Vector.`,
    brand: organization,
    eyebrow: 'You’re invited',
    heading: `Join ${project.name} at ${organization.name}`,
    intro: `<p style="margin:0"><strong>${escapeHtml(inviterName)}</strong> invited you to collaborate on the <strong>${escapeHtml(project.name)}</strong> project in the <strong>${escapeHtml(organization.name)}</strong> organization on Vector.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      { label: 'Project', value: projectLine(project) },
      roleRow(PROJECT_ROLE_DETAILS, role),
      { label: 'Invited by', value: inviterLine({ inviterName, inviterEmail }) },
    ],
    actionLabel: 'Accept & Start my day',
    actionUrl: inviteLinkFor(token),
    secondaryLabel: `Preview ${organization.name}’s workday`,
    secondaryUrl: workdayPreviewLinkFor(organization.slug),
    note: `<strong>What happens next?</strong> One click sets up your account. You’ll land on Home to <strong>Start my day</strong> — standup, tasks, meetings and messages. You get a temporary password (also by email) and choose your own when you first sign in.`,
    footer: invitationFooter(email, inviterName),
  }),
});

/** A new person invited to an organization. */
export const organizationInviteEmail = ({ inviterName, inviterEmail, organization, role = 'member', email, token }) => ({
  subject: `${inviterName} invited you to join ${organization.name} on Vector`,
  html: renderLayout({
    preheader: `Accept to Start my day with the ${organization.name} team on Vector.`,
    brand: organization,
    eyebrow: 'You’re invited',
    heading: `Join ${organization.name} on Vector`,
    intro: `<p style="margin:0"><strong>${escapeHtml(inviterName)}</strong> invited you to the <strong>${escapeHtml(organization.name)}</strong> organization. Plan work, track tasks and collaborate with your team in one place.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      roleRow(ORGANIZATION_ROLE_DETAILS, role),
      { label: 'Invited by', value: inviterLine({ inviterName, inviterEmail }) },
    ],
    actionLabel: 'Accept & Start my day',
    actionUrl: inviteLinkFor(token),
    secondaryLabel: `Preview ${organization.name}’s workday`,
    secondaryUrl: workdayPreviewLinkFor(organization.slug),
    note: `<strong>What happens next?</strong> One click sets up your account. You’ll land on Home to <strong>Start my day</strong> — standup, tasks, meetings and messages. You get a temporary password (also by email) and choose your own when you first sign in.`,
    footer: invitationFooter(email, inviterName),
  }),
});

/** After a one-click invitation: the account exists, here is how to sign in until they choose their own password. */
export const accountReadyEmail = ({ name, email, temporaryPassword, organization }) => ({
  subject: organization ? `Your Vector account for ${organization.name} is ready` : 'Your Vector account is ready',
  html: renderLayout({
    preheader: 'Account ready — Start my day on Home after you choose your password.',
    brand: organization ?? null,
    eyebrow: 'Account ready',
    heading: `Welcome to Vector, ${name}`,
    intro: `<p style="margin:0">Your account is set up${organization ? ` and you are in <strong>${escapeHtml(organization.name)}</strong>` : ''}. After you choose your own password, open Home and <strong>Start my day</strong> — standup, tasks, meetings and messages.</p>`,
    details: [
      { label: 'Email', value: escapeHtml(email) },
      { label: 'Temporary password', value: `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:15px;font-weight:700;letter-spacing:1px">${escapeHtml(temporaryPassword)}</span>` },
    ],
    actionLabel: 'Start my day',
    actionUrl: appUrl('/?startDay=1'),
    note: 'For your security this password only works until you set your own. Never share it with anyone.',
    footer: `This email was sent to ${email} because an invitation to Vector was accepted. If that was not you, reset your password from the sign-in page.`,
  }),
});

/** Someone who already has an account was added to an organization. */
export const addedToOrganizationEmail = ({ inviterName, inviterEmail, organization, role = 'member' }) => ({
  subject: `You were added to ${organization.name} on Vector`,
  html: renderLayout({
    preheader: `${inviterName} added you to ${organization.name} — Start my day on Home.`,
    brand: organization,
    eyebrow: 'New organization',
    heading: `You now have access to ${organization.name}`,
    intro: `<p style="margin:0"><strong>${escapeHtml(inviterName)}</strong> added you to the <strong>${escapeHtml(organization.name)}</strong> organization. Open Home and <strong>Start my day</strong> — standup, tasks, meetings and messages.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      roleRow(ORGANIZATION_ROLE_DETAILS, role),
      { label: 'Added by', value: inviterLine({ inviterName, inviterEmail }) },
    ],
    actionLabel: 'Start my day',
    actionUrl: appUrl('/?startDay=1'),
  }),
});

/** Someone who already has an account was added to a project. */
export const addedToProjectEmail = ({ inviterName, inviterEmail, organization, project, role = 'member' }) => ({
  subject: `You were added to ${project.name} in ${organization.name}`,
  html: renderLayout({
    preheader: `${inviterName} gave you access to ${project.name}.`,
    brand: organization,
    eyebrow: 'New project',
    heading: `You now have access to ${project.name}`,
    intro: `<p style="margin:0"><strong>${escapeHtml(inviterName)}</strong> added you to the <strong>${escapeHtml(project.name)}</strong> project in <strong>${escapeHtml(organization.name)}</strong>.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      { label: 'Project', value: projectLine(project) },
      roleRow(PROJECT_ROLE_DETAILS, role),
      { label: 'Added by', value: inviterLine({ inviterName, inviterEmail }) },
    ],
    actionLabel: 'Open project',
    // Through the organization's address, so it opens in the right organization for people who belong to several.
    actionUrl: appUrl(`${organization.slug ? `/${organization.slug}` : ''}/projects/${project.id}/board`),
  }),
});

/** To the super admin: a new organization is waiting for approval. */
export const organizationReviewRequestEmail = ({ organization, creator }) => ({
  subject: `New organization waiting for approval: ${organization.name}`,
  html: renderLayout({
    preheader: `${creator.name} created ${organization.name}. Approve it so the team can start using Vector.`,
    eyebrow: 'Approval needed',
    heading: `${organization.name} is waiting for approval`,
    intro: `<p style="margin:0"><strong>${escapeHtml(creator.name)}</strong> created a new organization. Nobody in it can use the portal until you approve it.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      { label: 'Created by', value: inviterLine({ inviterName: creator.name, inviterEmail: creator.email }) },
    ],
    actionLabel: 'Review organizations',
    actionUrl: appUrl('/super-admin'),
    footer: 'You received this email because you are the super admin of this Vector portal.',
  }),
});

/** Org admin asked the portal to upgrade plan / raise limits. */
export const planUpgradeRequestEmail = ({ organization, requester, targetLabel, note }) => ({
  subject: `Plan request: ${organization.name} wants ${targetLabel}`,
  html: renderLayout({
    preheader: `${requester.name} requested ${targetLabel} for ${organization.name}.`,
    eyebrow: 'Plan request',
    heading: `${organization.name} requested ${targetLabel}`,
    intro: `<p style="margin:0"><strong>${escapeHtml(requester.name)}</strong> asked to ${escapeHtml(targetLabel.toLowerCase())} for <strong>${escapeHtml(organization.name)}</strong>. Change their plan in Super Admin to fulfill it.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      { label: 'Requested by', value: inviterLine({ inviterName: requester.name, inviterEmail: requester.email }) },
      { label: 'Request', value: targetLabel },
      ...(note ? [{ label: 'Note', value: note }] : []),
    ],
    actionLabel: 'Open Super Admin',
    actionUrl: appUrl('/super-admin'),
    footer: 'You received this email because you are the super admin of this Vector portal.',
  }),
});

/** To the organization's creator: the super admin approved it. */
export const organizationApprovedEmail = ({ organization, name }) => ({
  subject: `${organization.name} is approved — welcome to Vector`,
  html: renderLayout({
    preheader: `Your organization ${organization.name} is ready to use.`,
    brand: organization,
    eyebrow: 'Approved',
    heading: `${organization.name} is ready to use`,
    intro: `<p style="margin:0">Hi ${escapeHtml(name)}, good news: <strong>${escapeHtml(organization.name)}</strong> was approved. You can now create projects and invite your team.</p>`,
    details: [{ label: 'Organization', value: organizationLine(organization) }],
    actionLabel: `Open ${organization.name}`,
    actionUrl: appUrl(`/${organization.slug}`),
  }),
});

/** To the organization's creator: the super admin did not approve it. */
export const organizationRejectedEmail = ({ organization, name, reason }) => ({
  subject: `${organization.name} was not approved`,
  html: renderLayout({
    preheader: `Your organization ${organization.name} was not approved.`,
    brand: organization,
    eyebrow: 'Not approved',
    heading: `${organization.name} was not approved`,
    intro: `<p style="margin:0">Hi ${escapeHtml(name)}, the portal administrator did not approve <strong>${escapeHtml(organization.name)}</strong>, so it cannot be used for now.</p>`,
    details: [
      { label: 'Organization', value: organizationLine(organization) },
      ...(reason ? [{ label: 'Reason', value: escapeHtml(reason) }] : []),
    ],
    footer: 'If you think this is a mistake, reply to this email or contact the portal administrator.',
  }),
});

export const passwordResetEmail = ({ name, token }) => ({
  subject: 'Reset your Vector password',
  html: renderLayout({
    preheader: 'Use this link within 1 hour to choose a new password.',
    eyebrow: 'Account security',
    heading: 'Reset your password',
    intro: `<p style="margin:0">Hi ${escapeHtml(name)}, use the button below to choose a new password. The link expires in 1 hour.</p>`,
    actionLabel: 'Reset password',
    actionUrl: appUrl(`/reset-password?token=${token}`),
    footer: 'If you did not request this, you can safely ignore this email.',
  }),
});

export const secretSantaEmail = ({ recipientName, giftFor, teamName, gameName }) => {
  const name = escapeHtml(recipientName);
  const gift = escapeHtml(giftFor);
  const team = escapeHtml(teamName);
  const draw = escapeHtml(gameName || 'Secret Santa');
  const openUrl = isPublicAppUrl() ? appUrl('/secret-santa') : '';
  const openAction = openUrl
    ? `<a href="${openUrl}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 18px;border-radius:999px">Open Secret Santa</a>`
    : `<p style="margin:0;font-size:14px;line-height:1.6;color:#d6d3cd">Open Vector and go to Secret Santa to see your match.</p>`;
  return {
    subject: 'Your Secret Santa match is ready',
    text: `Hi ${recipientName}, your Secret Santa match for ${teamName} is ${giftFor}. Keep it to yourself.${openUrl ? ` Open ${openUrl}` : ' Open Vector and go to Secret Santa.'}`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Your Secret Santa match is ready</title></head>
<body style="margin:0;padding:0;background:#f6f1ea;font-family:${FONT};color:#1c1917">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">Your Secret Santa match for ${team} is ready.</div>
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#f6f1ea"><tr><td align="center" style="padding:36px 16px">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px">
      <tr><td style="padding:0 6px 16px;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#9f1239">Vector · ${draw}</td></tr>
      <tr><td style="background:#14261d;border-radius:24px;overflow:hidden">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="padding:28px 28px 8px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#f5d08a">${team}</td></tr>
          <tr><td style="padding:0 28px 8px;font-size:28px;line-height:1.2;font-weight:700;color:#fffaf3">Hi ${name}, your match is ready.</td></tr>
          <tr><td style="padding:0 28px 22px;font-size:15px;line-height:1.6;color:#d6d3cd">Only you can see who you are gifting. Admins cannot see the names.</td></tr>
          <tr><td style="padding:0 20px 20px">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#fffaf3;border-radius:18px">
              <tr><td style="padding:22px 22px 6px;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#9f1239">You are gifting</td></tr>
              <tr><td style="padding:0 22px 22px;font-size:26px;line-height:1.25;font-weight:700;color:#14261d">${gift}</td></tr>
            </table>
          </td></tr>
          <tr><td style="padding:0 28px 28px">
            ${openAction}
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:18px 8px 0;font-size:12px;line-height:1.6;color:#78716c">You received this because your team released Secret Santa. Keep this to yourself. This email was sent only to you.</td></tr>
    </table>
  </td></tr></table>
</body></html>`,
  };
};

export const notificationEmail = ({ title, body, link }) => ({
  subject: title,
  html: renderLayout({
    preheader: body,
    heading: title,
    intro: body ? `<p style="margin:0">${escapeHtml(body)}</p>` : '',
    actionLabel: 'View in Vector',
    actionUrl: link ? appUrl(link) : null,
    footer: 'Manage email notifications in Settings → Notifications.',
  }),
});

const MEETING_EMAIL_COPY = {
  invite: { eyebrow: 'Meeting invitation', subject: 'Invitation', action: 'Open the meeting' },
  update: { eyebrow: 'Meeting changed', subject: 'Updated', action: 'Open the meeting' },
  cancel: { eyebrow: 'Meeting cancelled', subject: 'Cancelled', action: null },
};

/**
 * A meeting invitation, change or cancellation (`kind`), sent with a calendar file. `when` is already written in the
 * recipient's own time zone.
 */
export const meetingEmail = ({ kind, title, when, duration, hostName, organization, agenda, link, dialIn = null }) => {
  const copy = MEETING_EMAIL_COPY[kind];
  const heading =
    kind === 'invite' ? `${hostName ?? 'Someone'} invited you to “${title}”` : kind === 'update' ? `“${title}” has changed` : `“${title}” was cancelled`;
  const agendaHtml = agenda ? `<p style="margin:12px 0 0;white-space:pre-wrap">${escapeHtml(agenda)}</p>` : '';
  return {
    subject: `${copy.subject}: ${title} · ${when}`,
    html: renderLayout({
      preheader: `${when} · ${duration}`,
      brand: organization ? { name: organization.name, slug: organization.slug, logoUrl: organization.logoUrl } : null,
      eyebrow: copy.eyebrow,
      heading,
      intro:
        kind === 'cancel'
          ? `<p style="margin:0">${escapeHtml(hostName ?? 'The host')} cancelled this meeting. Open the attached calendar file to remove it from your calendar.</p>`
          : `<p style="margin:0">${kind === 'invite' ? 'You are invited to a video meeting in Vector.' : 'The meeting’s details changed. Here they are now.'}</p>${agendaHtml}`,
      details: [
        { label: 'When', value: escapeHtml(when), hint: duration },
        ...(hostName ? [{ label: 'Host', value: escapeHtml(hostName) }] : []),
        ...(dialIn && kind !== 'cancel' ? [{ label: 'By phone', value: escapeHtml(dialIn.number), hint: `PIN ${escapeHtml(dialIn.pin)}#` }] : []),
      ],
      actionLabel: copy.action,
      actionUrl: copy.action && link ? appUrl(link) : null,
      secondaryLabel: kind === 'invite' && organization?.slug ? `Preview ${organization.name}’s workday` : null,
      secondaryUrl: kind === 'invite' && organization?.slug ? workdayPreviewLinkFor(organization.slug) : null,
      note: kind === 'cancel' ? null : 'The attached calendar file adds the meeting to Outlook, Google Calendar or Apple Calendar.',
      footer: 'You received this email because you were invited to a meeting in Vector. Manage email notifications in Settings → Notifications.',
    }),
  };
};

/**
 * After a meeting: what was discussed and decided, the reader's own action items first, and a link to the
 * recording, transcript and chat.
 */
export const meetingRecapEmail = ({ title, when, organization, summary, mine = [], others = [], recordings = 0, link }) => {
  const list = (items) =>
    `<ul style="margin:6px 0 0;padding-left:20px">${items
      .map((item) => `<li style="margin:2px 0">${escapeHtml(item.text)}${item.owner ? ` <span style="color:#71717a">&middot; ${escapeHtml(item.owner)}</span>` : ''}${item.due ? ` <span style="color:#71717a">&middot; due ${escapeHtml(item.due)}</span>` : ''}</li>`)
      .join('')}</ul>`;
  const section = (heading, body) => `<p style="margin:18px 0 0;font-weight:600;color:#18181b">${escapeHtml(heading)}</p>${body}`;
  const intro = [
    summary?.text ? `<p style="margin:0;white-space:pre-wrap">${escapeHtml(summary.text)}</p>` : `<p style="margin:0">The notes from the meeting are ready.</p>`,
    summary?.decisions?.length ? section('Decisions', list(summary.decisions.map((text) => ({ text })))) : '',
    mine.length ? section('Your action items', list(mine)) : '',
    others.length ? section('Other action items', list(others)) : '',
  ].join('');
  return {
    subject: `Recap: ${title} · ${when}`,
    html: renderLayout({
      preheader: summary?.text?.slice(0, 120) ?? `Notes from ${title}`,
      brand: organization ? { name: organization.name, slug: organization.slug, logoUrl: organization.logoUrl } : null,
      eyebrow: 'Meeting recap',
      heading: title,
      intro,
      details: [{ label: 'When', value: escapeHtml(when) }, ...(recordings ? [{ label: 'Recording', value: `${recordings} ${recordings === 1 ? 'recording' : 'recordings'} to watch` }] : [])],
      actionLabel: mine.length || others.length ? 'Turn into tasks' : 'Open the meeting',
      actionUrl: link,
      note: summary
        ? 'Written by the AI assistant from what was said and shared in the meeting. Check it, then turn action items into owned tasks on Home or in the meeting.'
        : null,
      footer: 'You received this recap because you were invited to this meeting. Manage email notifications in Settings → Notifications.',
    }),
  };
};

export const dailyDigestEmail = ({ name, sections }) => ({
  subject: 'Your Vector daily digest',
  html: renderLayout({
    preheader: 'Your work for today at a glance.',
    eyebrow: 'Daily digest',
    heading: `Good morning, ${name}`,
    intro: sections
      .filter((section) => section.issues.length)
      .map(
        (section) =>
          `<p style="margin:16px 0 6px;font-weight:600">${escapeHtml(section.title)}</p><ul style="padding-left:18px;margin:0">${section.issues
            .map((issue) => `<li><a href="${appUrl(`/issues/${issue.key}`)}" style="color:${BRAND}">${escapeHtml(issue.key)}</a> ${escapeHtml(issue.title)}</li>`)
            .join('')}</ul>`,
      )
      .join(''),
    actionLabel: 'Open my tasks',
    actionUrl: appUrl('/'),
    footer: 'Turn off the daily digest in Settings → Notifications.',
  }),
});

/** Day-2 / day-7 habit nudge: get them back into the workday loop. */
export const workdayNudgeEmail = ({ name, day, reasons, link }) => ({
  subject: day === 2 ? 'Day 2 on Vector — Start my day' : 'Day 7 on Vector — Keep the workday loop going',
  html: renderLayout({
    preheader: reasons.join(' · '),
    eyebrow: day === 2 ? 'Day 2' : 'Day 7',
    heading: `${name}, your workday loop is waiting`,
    intro: `<p style="margin:0">Teams that run standup → tasks → meetings → messages stick with Vector. Right now: <strong>${escapeHtml(reasons.join(' · '))}</strong>.</p>`,
    actionLabel: 'Start my day',
    actionUrl: appUrl(link || '/?startDay=1'),
    footer: 'You’re getting this because you’re building a habit in Vector. Manage email notifications in Settings → Notifications.',
  }),
});

/** Monday morning reports overview for people with `weeklyReportsEmail`. */
export const weeklyReportsEmail = ({ name, period, totals, byProject }) => {
  const projectRows = (byProject ?? [])
    .map(
      (row) =>
        `<tr>
          <td style="padding:6px 8px;border-bottom:1px solid #e4e4e7">${escapeHtml(row.project.name)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e4e4e7;text-align:right">${row.open}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e4e4e7;text-align:right">${row.completedInPeriod}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e4e4e7;text-align:right">${row.overdue}</td>
        </tr>`,
    )
    .join('');
  return {
    subject: 'Your Vector weekly reports overview',
    html: renderLayout({
      preheader: `${totals.open} open · ${totals.completedInPeriod} completed · ${totals.overdue} overdue`,
      eyebrow: 'Weekly reports',
      heading: `Hi ${name}, here’s last week`,
      intro: `<p style="margin:0 0 12px">${escapeHtml(period.from)} – ${escapeHtml(period.to)}</p>
        <p style="margin:0"><strong>${totals.open}</strong> open · <strong>${totals.completedInPeriod}</strong> completed · <strong>${totals.overdue}</strong> overdue · <strong>${totals.completionRate}%</strong> complete</p>
        ${
          projectRows
            ? `<table style="width:100%;border-collapse:collapse;margin:16px 0 0;font-size:13px">
                <thead><tr>
                  <th style="text-align:left;padding:6px 8px;border-bottom:2px solid #e4e4e7">Project</th>
                  <th style="text-align:right;padding:6px 8px;border-bottom:2px solid #e4e4e7">Open</th>
                  <th style="text-align:right;padding:6px 8px;border-bottom:2px solid #e4e4e7">Done</th>
                  <th style="text-align:right;padding:6px 8px;border-bottom:2px solid #e4e4e7">Overdue</th>
                </tr></thead>
                <tbody>${projectRows}</tbody>
              </table>`
            : ''
        }`,
      actionLabel: 'Open reports',
      actionUrl: appUrl('/reports'),
      footer: 'Turn off weekly reports in Settings → Notifications.',
    }),
  };
};
