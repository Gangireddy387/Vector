import { Op } from 'sequelize';
import { AttendanceRecord, Issue, Project, ProjectMember, Timesheet, User, WorkLog } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime } from '../../shared/utils/timezone.js';
import { holidayMap, loadSettings, zoneOf } from '../attendance/attendance.service.js';
import { isWeeklyOff, minutesBetween } from '../attendance/attendance-rules.js';
import { activeMembers, approverIdsFor, assertCanReview, inScope, reviewScope } from '../attendance/hr-access.js';
import { notifyUsers } from '../notifications/notification.service.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import {
  EDIT_WINDOW_WEEKS,
  assertEntriesAllowed,
  isMonday,
  mondayOf,
  normalizeEntries,
  timesheetDueDate,
  weekDates,
} from './timesheet-rules.js';

const WITH_PEOPLE = [
  { model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES },
  { model: User, as: 'reviewedBy', attributes: USER_SUMMARY_ATTRIBUTES },
];

export const serializeTimesheet = (row) => ({
  id: row.id,
  userId: row.userId,
  user: row.user ?? null,
  weekStart: row.weekStart,
  status: row.status,
  entries: row.entries ?? [],
  totalMinutes: row.totalMinutes,
  note: row.note,
  submittedAt: row.submittedAt,
  reviewedBy: row.reviewedBy ?? null,
  reviewedAt: row.reviewedAt,
  reviewNote: row.reviewNote,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const todayFor = (user, now = new Date()) => localDateTime(zoneOf(user), now).date;

function assertWeek(weekStart, today) {
  if (!isMonday(weekStart)) throw ApiError.badRequest('A timesheet week starts on a Monday');
  if (weekStart > mondayOf(today)) throw ApiError.badRequest('You cannot fill a timesheet for a future week');
  if (weekStart < addDaysToDate(mondayOf(today), -EDIT_WINDOW_WEEKS * 7)) {
    throw ApiError.badRequest(`Timesheets older than ${EDIT_WINDOW_WEEKS} weeks cannot be changed`);
  }
}

const canEditStatus = (status) => !status || status === 'draft' || status === 'rejected';

/** Work-log time on tasks in this organization, grouped by day and project, in the person's own time zone. */
async function workLogEntries({ user, organizationId, weekStart }) {
  const from = new Date(`${addDaysToDate(weekStart, -1)}T00:00:00Z`);
  const to = new Date(`${addDaysToDate(weekStart, 8)}T00:00:00Z`);
  const logs = await WorkLog.findAll({
    where: { userId: user.id, loggedAt: { [Op.gte]: from, [Op.lt]: to } },
    include: [
      {
        model: Issue,
        as: 'issue',
        attributes: ['id', 'key', 'title', 'projectId'],
        required: true,
        include: [{ model: Project, as: 'project', attributes: ['id', 'name'], where: { organizationId }, required: true }],
      },
    ],
  });
  const dates = weekDates(weekStart);
  const grouped = new Map();
  for (const log of logs) {
    const date = localDateTime(zoneOf(user), log.loggedAt).date;
    const day = dates.indexOf(date);
    if (day < 0) continue;
    const key = `${day}:${log.issue.project.id}`;
    const entry = grouped.get(key) ?? { day, projectId: log.issue.project.id, project: log.issue.project.name, activity: null, start: null, end: null, minutes: 0, note: null, issues: new Set() };
    entry.minutes += log.minutes;
    entry.issues.add(log.issue.key);
    grouped.set(key, entry);
  }
  return [...grouped.values()]
    .map(({ issues, ...entry }) => ({ ...entry, note: [...issues].slice(0, 6).join(', ') }))
    .sort((a, b) => a.day - b.day || a.project.localeCompare(b.project));
}

async function myProjects({ user, organizationId }) {
  const memberships = await ProjectMember.findAll({
    where: { userId: user.id },
    include: [{ model: Project, as: 'project', attributes: ['id', 'name'], where: { organizationId }, required: true }],
  });
  return memberships.map((membership) => ({ id: membership.project.id, name: membership.project.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What each day of a week is for one person (working day, weekly off, holiday, before they joined), the hours expected,
 * and what attendance punched. Shared by the person's own week and a reviewer's view of it.
 */
async function buildDays({ userId, organizationId, employedFrom, weekStart, settings, today }) {
  const dates = weekDates(weekStart);
  const [records, holidays] = await Promise.all([
    AttendanceRecord.findAll({ where: { userId, workDate: { [Op.between]: [dates[0], dates[6]] } } }),
    holidayMap(organizationId, dates[0], dates[6]),
  ]);
  const recordByDate = new Map(records.map((record) => [record.workDate, record]));
  return dates.map((date, day) => {
    const holiday = holidays.get(date);
    const record = recordByDate.get(date);
    let kind = 'working';
    if (employedFrom && date < employedFrom) kind = 'not_employed';
    else if (holiday && !holiday.isOptional) kind = 'holiday';
    else if (isWeeklyOff(date, settings)) kind = 'weekly_off';
    return {
      date,
      day,
      kind,
      holiday: holiday?.name ?? null,
      future: date > today,
      expectedMinutes: kind === 'working' ? settings.fullDayMinutes : 0,
      punchedMinutes: record?.checkOutAt ? minutesBetween(record.checkInAt, record.checkOutAt) : 0,
      checkInAt: record?.checkInAt ?? null,
      checkOutAt: record?.checkOutAt ?? null,
      loggedMinutes: 0,
    };
  });
}

/** One week for the person: their sheet, what each day is, what attendance and work logs show, and what they may do. */
export async function getWeek(ctx, weekStart, now = new Date()) {
  const { user, organizationId, employedFrom } = ctx;
  const today = todayFor(user, now);
  if (!isMonday(weekStart)) throw ApiError.badRequest('A timesheet week starts on a Monday');
  if (weekStart > mondayOf(today)) throw ApiError.badRequest('You cannot open a future week');
  const settings = await loadSettings(organizationId);
  const [sheet, previous, baseDays, suggestions, projects] = await Promise.all([
    Timesheet.findOne({ where: { userId: user.id, weekStart }, include: WITH_PEOPLE }),
    Timesheet.findOne({ where: { userId: user.id, weekStart: addDaysToDate(weekStart, -7) } }),
    buildDays({ userId: user.id, organizationId, employedFrom, weekStart, settings, today }),
    workLogEntries({ user, organizationId, weekStart }),
    myProjects({ user, organizationId }),
  ]);
  const loggedByDay = new Map();
  suggestions.forEach((entry) => loggedByDay.set(entry.day, (loggedByDay.get(entry.day) ?? 0) + entry.minutes));
  const days = baseDays.map((day) => ({ ...day, loggedMinutes: loggedByDay.get(day.day) ?? 0 }));

  const inWindow = weekStart >= addDaysToDate(mondayOf(today), -EDIT_WINDOW_WEEKS * 7);
  const dueDate = timesheetDueDate(weekStart, settings.timesheetDueWeekday);
  const status = sheet?.status ?? null;
  return {
    weekStart,
    today,
    dueDate,
    overdue: Boolean(settings.timesheetsRequired) && dueDate < today && status !== 'approved' && status !== 'submitted',
    required: settings.timesheetsRequired,
    missedAction: settings.timesheetMissedAction,
    timesheet: sheet ? serializeTimesheet(sheet) : null,
    canEdit: canEditStatus(status) && inWindow,
    days,
    expectedMinutes: days.reduce((sum, day) => sum + day.expectedMinutes, 0),
    punchedMinutes: days.reduce((sum, day) => sum + day.punchedMinutes, 0),
    previousEntries: previous?.entries ?? [],
    workLogEntries: suggestions,
    projects,
  };
}

export async function saveWeek(ctx, { weekStart, entries, note }, { submit = false, now = new Date() } = {}) {
  const { user, organizationId, employedFrom } = ctx;
  const today = todayFor(user, now);
  assertWeek(weekStart, today);
  const existing = await Timesheet.findOne({ where: { userId: user.id, weekStart } });
  if (existing && !canEditStatus(existing.status)) {
    throw ApiError.conflict(existing.status === 'submitted' ? 'This week is submitted. Withdraw it to make changes.' : 'This week is approved and cannot be changed.');
  }
  const cleaned = normalizeEntries(entries);
  assertEntriesAllowed(cleaned.entries, weekStart, { today, employedFrom });
  if (submit && cleaned.totalMinutes <= 0) throw ApiError.badRequest('Add some time before submitting');

  const values = {
    organizationId,
    userId: user.id,
    weekStart,
    entries: cleaned.entries,
    totalMinutes: cleaned.totalMinutes,
    note: note?.trim() || null,
    // Saving a sent-back sheet without submitting keeps it "rejected" so the reviewer's note stays visible.
    status: submit ? 'submitted' : existing?.status === 'rejected' ? 'rejected' : 'draft',
    submittedAt: submit ? now : (existing?.submittedAt ?? null),
  };
  // Resubmitting starts a fresh review.
  if (submit) Object.assign(values, { reviewedById: null, reviewedAt: null, reviewNote: null });
  const row = existing ? await existing.update(values) : await Timesheet.create(values);

  if (submit) {
    const approvers = await approverIdsFor(organizationId, user.id);
    await notifyUsers({
      userIds: approvers,
      actorId: user.id,
      type: 'timesheet_submitted',
      title: `${user.name} submitted a timesheet for the week of ${weekStart}`,
      body: `${Math.round((cleaned.totalMinutes / 60) * 10) / 10} hours`,
      link: '/timesheets/review',
    });
  }
  return serializeTimesheet(await Timesheet.findByPk(row.id, { include: WITH_PEOPLE }));
}

export async function withdraw({ user }, id) {
  const row = await Timesheet.findOne({ where: { id, userId: user.id }, include: WITH_PEOPLE });
  if (!row) throw ApiError.notFound('Timesheet not found');
  if (row.status !== 'submitted') throw ApiError.conflict('Only a submitted timesheet can be withdrawn');
  await row.update({ status: 'draft', submittedAt: null });
  return serializeTimesheet(row);
}

/** `mine` = your own sheets; `team` = submitted sheets of people you review (HR: everyone); drafts stay private. */
export async function listTimesheets(req, { view, status, weekStart }) {
  const where = { organizationId: req.organization.id };
  if (weekStart) where.weekStart = weekStart;
  if (view === 'team') {
    // Drafts are private to their owner.
    if (status === 'draft') return [];
    const scope = await reviewScope(req);
    if (!scope.all) {
      if (!scope.userIds.length) return [];
      where.userId = scope.userIds;
    }
    where.status = status ?? { [Op.ne]: 'draft' };
  } else {
    where.userId = req.user.id;
    if (status) where.status = status;
  }
  const rows = await Timesheet.findAll({ where, include: WITH_PEOPLE, order: [['weekStart', 'DESC'], ['submittedAt', 'ASC']], limit: 300 });
  return rows.map(serializeTimesheet);
}

export async function getTimesheet(req, id) {
  const row = await Timesheet.findOne({ where: { id, organizationId: req.organization.id }, include: WITH_PEOPLE });
  if (!row) throw ApiError.notFound('Timesheet not found');
  if (row.userId !== req.user.id) {
    const scope = await reviewScope(req);
    if (!inScope(scope, row.userId) || row.status === 'draft') throw ApiError.notFound('Timesheet not found');
  }
  // Show reviewers what each day was (working, off, holiday) and what attendance recorded, next to the entries.
  const organizationId = req.organization.id;
  const [settings, owner, [member]] = await Promise.all([
    loadSettings(organizationId),
    User.findByPk(row.userId, { attributes: ['id', 'timezone'] }),
    activeMembers(organizationId, [row.userId]),
  ]);
  const today = todayFor(owner ?? req.user);
  const days = await buildDays({
    userId: row.userId,
    organizationId,
    employedFrom: member?.employedFrom ?? null,
    weekStart: row.weekStart,
    settings,
    today,
  });
  return {
    ...serializeTimesheet(row),
    punchedByDay: days.map((day) => day.punchedMinutes),
    days,
    dueDate: timesheetDueDate(row.weekStart, settings.timesheetDueWeekday),
    expectedMinutes: days.reduce((sum, day) => sum + day.expectedMinutes, 0),
    punchedMinutes: days.reduce((sum, day) => sum + day.punchedMinutes, 0),
  };
}

/** Everyone in scope for a week with their sheet's status (or `missing`) and totals. */
export async function board(req, { weekStart }) {
  const scope = await reviewScope(req);
  const organizationId = req.organization.id;
  const settings = await loadSettings(organizationId);
  const today = todayFor(req.user);
  if (!isMonday(weekStart)) throw ApiError.badRequest('A timesheet week starts on a Monday');
  if (!scope.all && !scope.userIds.length) return { weekStart, dueDate: timesheetDueDate(weekStart, settings.timesheetDueWeekday), required: settings.timesheetsRequired, missedAction: settings.timesheetMissedAction, rows: [], counts: {}, scope: 'none' };
  const members = await activeMembers(organizationId, scope.all ? null : scope.userIds);
  const sheets = await Timesheet.findAll({ where: { organizationId, weekStart, userId: members.map(({ user }) => user.id) } });
  const byUser = new Map(sheets.map((sheet) => [sheet.userId, sheet]));
  const counts = { missing: 0, draft: 0, submitted: 0, approved: 0, rejected: 0 };
  const weekEnd = addDaysToDate(weekStart, 6);
  const rows = members
    .filter(({ user, employedFrom }) => user.id !== req.user.id && employedFrom <= weekEnd)
    .map(({ user }) => {
      const sheet = byUser.get(user.id);
      const status = sheet?.status ?? 'missing';
      counts[status] += 1;
      return {
        user: { id: user.id, name: user.name, email: user.email, avatarColor: user.avatarColor, avatarUrl: user.avatarUrl, title: user.title },
        status,
        timesheetId: sheet?.id ?? null,
        totalMinutes: sheet?.totalMinutes ?? 0,
        submittedAt: sheet?.submittedAt ?? null,
      };
    });
  return {
    weekStart,
    today,
    dueDate: timesheetDueDate(weekStart, settings.timesheetDueWeekday),
    required: settings.timesheetsRequired,
    missedAction: settings.timesheetMissedAction,
    rows,
    counts,
    scope: scope.all ? 'all' : 'team',
  };
}

async function loadForReview(req, id) {
  const row = await Timesheet.findOne({ where: { id, organizationId: req.organization.id }, include: WITH_PEOPLE });
  if (!row) throw ApiError.notFound('Timesheet not found');
  await assertCanReview(req, row.userId);
  if (row.status !== 'submitted') throw ApiError.conflict('Only submitted timesheets can be reviewed');
  return row;
}

export async function approve(req, id) {
  const row = await loadForReview(req, id);
  await row.update({ status: 'approved', reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: null });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'timesheet_reviewed',
    title: `Your timesheet for the week of ${row.weekStart} was approved`,
    link: `/timesheets?week=${row.weekStart}`,
  });
  return serializeTimesheet(await Timesheet.findByPk(id, { include: WITH_PEOPLE }));
}

export async function reject(req, id, { note }) {
  const row = await loadForReview(req, id);
  await row.update({ status: 'rejected', reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: note });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'timesheet_reviewed',
    title: `Your timesheet for the week of ${row.weekStart} needs changes`,
    body: note,
    link: `/timesheets?week=${row.weekStart}`,
  });
  return serializeTimesheet(await Timesheet.findByPk(id, { include: WITH_PEOPLE }));
}

/** Nudges everyone in scope who has not submitted that week (no sheet, draft, or sent back). */
export async function remind(req, { weekStart }) {
  const { rows } = await board(req, { weekStart });
  const targets = rows.filter((row) => ['missing', 'draft', 'rejected'].includes(row.status)).map((row) => row.user.id);
  if (!targets.length) return { reminded: 0 };
  await notifyUsers({
    userIds: targets,
    actorId: req.user.id,
    type: 'timesheet_reminder',
    title: `Please submit your timesheet for the week of ${weekStart}`,
    link: `/timesheets?week=${weekStart}`,
  });
  return { reminded: targets.length };
}
