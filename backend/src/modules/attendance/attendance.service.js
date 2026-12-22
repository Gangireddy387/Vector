import { Op } from 'sequelize';
import {
  AttendancePeriod,
  AttendanceRecord,
  AttendanceRegularization,
  HrSetting,
  LeaveRequest,
  OrgHoliday,
  OrganizationMember,
} from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime, zonedTimeToUtc } from '../../shared/utils/timezone.js';
import { logWorkspaceAction } from '../workspace/workspace-audit.service.js';
import {
  deriveDayStatus,
  evaluateDay,
  isWeeklyOff,
  lateMinutesFor,
  monthDates,
  parseMonth,
  resolveHrSettings,
  summarizeDays,
} from './attendance-rules.js';
import { activeMembers, inScope, isOrgAdmin, reviewScope } from './hr-access.js';

/** A check-in older than this without a check-out is a forgotten punch, not a day still in progress. */
const OPEN_PUNCH_HOURS = 20;

export const zoneOf = (user) => user?.timezone || 'UTC';

export async function loadSettings(organizationId) {
  return resolveHrSettings(await HrSetting.findOne({ where: { organizationId } }));
}

export async function holidayMap(organizationId, start, end) {
  const rows = await OrgHoliday.findAll({ where: { organizationId, date: { [Op.between]: [start, end] } } });
  return new Map(rows.map((row) => [row.date, { id: row.id, name: row.name, isOptional: row.isOptional }]));
}

/** The closed-period row for the month a date falls in, if any. */
export const closedPeriodFor = (organizationId, dateOnly) =>
  AttendancePeriod.findOne({ where: { organizationId, year: Number(dateOnly.slice(0, 4)), month: Number(dateOnly.slice(5, 7)) } });

/** Throws when HR has closed the month a date falls in. */
export async function assertMonthOpen(organizationId, dateOnly) {
  if (await closedPeriodFor(organizationId, dateOnly)) {
    throw new ApiError(409, `Attendance for ${dateOnly.slice(0, 7)} is closed. Ask HR to reopen it.`, { code: 'period_closed' });
  }
}

export const serializeRecord = (record, { includeTelemetry = false } = {}) =>
  record
    ? {
        id: record.id,
        userId: record.userId,
        workDate: record.workDate,
        checkInAt: record.checkInAt,
        checkOutAt: record.checkOutAt,
        workedMinutes: record.workedMinutes,
        lateMinutes: record.lateMinutes,
        overtimeMinutes: record.overtimeMinutes,
        status: record.status,
        source: record.source,
        workMode: record.workMode,
        note: record.note,
        lateReason: record.lateReason ?? null,
        lateReasonAt: record.lateReasonAt ?? null,
        lateReasonStatus: record.lateReasonStatus ?? null,
        lateReasonReviewedAt: record.lateReasonReviewedAt ?? null,
        lateReasonReviewNote: record.lateReasonReviewNote ?? null,
        ...(includeTelemetry
          ? {
              checkInIp: record.checkInIp ?? null,
              checkOutIp: record.checkOutIp ?? null,
              checkInLocation:
                record.checkInLat != null && record.checkInLng != null
                  ? { lat: record.checkInLat, lng: record.checkInLng, accuracy: record.checkInAccuracy ?? null }
                  : null,
              checkOutLocation:
                record.checkOutLat != null && record.checkOutLng != null
                  ? { lat: record.checkOutLat, lng: record.checkOutLng, accuracy: record.checkOutAccuracy ?? null }
                  : null,
            }
          : {}),
      }
    : null;

async function openRecordFor(userId, now) {
  return AttendanceRecord.findOne({
    where: { userId, checkInAt: { [Op.gte]: new Date(now.getTime() - OPEN_PUNCH_HOURS * 3600000) }, checkOutAt: null },
    order: [['checkInAt', 'DESC']],
  });
}

const settingsView = (settings) => ({
  shiftStart: settings.shiftStart,
  graceMinutes: settings.graceMinutes,
  fullDayMinutes: settings.fullDayMinutes,
  halfDayMinutes: settings.halfDayMinutes,
  weeklyOffs: settings.weeklyOffs,
  regularizationWindowDays: settings.regularizationWindowDays,
});

/** The person's day right now: punch state, today's rules, and whether the month is locked. */
export async function getToday({ user, organizationId }, now = new Date()) {
  const settings = await loadSettings(organizationId);
  const today = localDateTime(zoneOf(user), now).date;
  const [record, open, holidays, period] = await Promise.all([
    AttendanceRecord.findOne({ where: { userId: user.id, workDate: today } }),
    openRecordFor(user.id, now),
    holidayMap(organizationId, today, today),
    closedPeriodFor(organizationId, today),
  ]);
  const holiday = holidays.get(today) ?? null;
  return {
    date: today,
    now: now.toISOString(),
    timeZone: zoneOf(user),
    record: serializeRecord(record),
    openRecord: serializeRecord(open),
    punchedIn: Boolean(open),
    holiday,
    weeklyOff: isWeeklyOff(today, settings),
    periodClosed: Boolean(period),
    settings: settingsView(settings),
  };
}

export async function punchIn({ user, organizationId }, { workMode = 'office', location, ip = null } = {}, now = new Date()) {
  const settings = await loadSettings(organizationId);
  const today = localDateTime(zoneOf(user), now).date;
  await assertMonthOpen(organizationId, today);
  if (await openRecordFor(user.id, now)) throw ApiError.conflict('You are already checked in. Check out first.');
  const existing = await AttendanceRecord.findOne({ where: { userId: user.id, workDate: today } });
  if (existing?.checkInAt) throw ApiError.conflict('You have already completed attendance for today.');
  if (existing?.status) throw ApiError.conflict('HR has already marked today. Ask HR to change it.');
  const lateMinutes = isWeeklyOff(today, settings)
    ? 0
    : lateMinutesFor({ checkInAt: now, workDate: today, settings, timeZone: zoneOf(user) });
  const record = await AttendanceRecord.create({
    organizationId,
    userId: user.id,
    workDate: today,
    checkInAt: now,
    lateMinutes,
    source: 'web',
    workMode,
    updatedById: user.id,
    checkInIp: ip ? String(ip).slice(0, 64) : null,
    checkInLat: location?.lat ?? null,
    checkInLng: location?.lng ?? null,
    checkInAccuracy: location?.accuracy != null ? Math.round(location.accuracy) : null,
  });
  return serializeRecord(record);
}

export async function punchOut({ user, organizationId }, { location, ip = null } = {}, now = new Date()) {
  const record = await openRecordFor(user.id, now);
  if (!record) throw ApiError.conflict('Check in first.');
  await assertMonthOpen(organizationId, record.workDate);
  const settings = await loadSettings(organizationId);
  const outcome = evaluateDay({ checkInAt: record.checkInAt, checkOutAt: now, workDate: record.workDate, settings, timeZone: zoneOf(user) });
  await record.update({
    checkOutAt: now,
    ...outcome,
    updatedById: user.id,
    checkOutIp: ip ? String(ip).slice(0, 64) : null,
    checkOutLat: location?.lat ?? null,
    checkOutLng: location?.lng ?? null,
    checkOutAccuracy: location?.accuracy != null ? Math.round(location.accuracy) : null,
  });
  return serializeRecord(record);
}

/** Loads a member and checks the signed-in person may look at their attendance (themselves, their reports, or HR). */
export async function loadTarget(req, userId) {
  if (!userId || userId === req.user.id) return { user: req.user, employedFrom: await joinedOn(req.organization.id, req.user.id) };
  const scope = await reviewScope(req);
  if (!inScope(scope, userId)) throw ApiError.forbidden('You can only view attendance for people who report to you');
  const [member] = await activeMembers(req.organization.id, [userId]);
  if (!member) throw ApiError.notFound('Person not found in this organization');
  return member;
}

async function joinedOn(organizationId, userId) {
  const membership = await OrganizationMember.findOne({ where: { organizationId, userId }, attributes: ['createdAt'] });
  return membership ? membership.createdAt.toISOString().slice(0, 10) : null;
}

/** The signed-in person acting on their own records: who, in which organization, and since when they belong to it. */
export async function selfContext(req) {
  return { user: req.user, organizationId: req.organization.id, employedFrom: await joinedOn(req.organization.id, req.user.id) };
}

/** Every day of a month for one person with its status, plus their totals. */
export async function buildMonth({ organizationId, user, employedFrom, month, settings, now = new Date() }) {
  const { year, month: monthNumber } = parseMonth(month);
  const { start, end, dates } = monthDates(year, monthNumber);
  const today = localDateTime(zoneOf(user), now).date;
  const [records, holidays, period, pending, pendingLeave] = await Promise.all([
    AttendanceRecord.findAll({ where: { userId: user.id, workDate: { [Op.between]: [start, end] } } }),
    holidayMap(organizationId, start, end),
    AttendancePeriod.findOne({ where: { organizationId, year, month: monthNumber } }),
    AttendanceRegularization.findAll({ where: { userId: user.id, status: 'pending', workDate: { [Op.between]: [start, end] } }, attributes: ['workDate'] }),
    LeaveRequest.findAll({
      where: { userId: user.id, status: 'pending', startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } },
      attributes: ['workingDates'],
    }),
  ]);
  const byDate = new Map(records.map((record) => [record.workDate, record]));
  const pendingDates = new Set(pending.map((row) => row.workDate));
  const pendingLeaveDates = new Set(pendingLeave.flatMap((row) => row.workingDates ?? []));
  const days = dates.map((date) => {
    const record = byDate.get(date) ?? null;
    const holiday = holidays.get(date) ?? null;
    const status = deriveDayStatus({ date, today, record, holiday, settings, employedFrom });
    return {
      date,
      weekday: new Date(`${date}T12:00:00Z`).getUTCDay(),
      status,
      holiday,
      record,
      pendingRegularization: pendingDates.has(date),
      pendingLeave: pendingLeaveDates.has(date),
    };
  });
  return { month, start, end, today, days, summary: summarizeDays(days), periodClosed: Boolean(period), closedAt: period?.closedAt ?? null };
}

export async function getCalendar(req, { month, userId }) {
  const target = await loadTarget(req, userId);
  const settings = await loadSettings(req.organization.id);
  const result = await buildMonth({ organizationId: req.organization.id, user: target.user, employedFrom: target.employedFrom, month, settings });
  return {
    ...result,
    userId: target.user.id,
    /** The person's own time zone: their punch times and HR edits are in this zone. */
    timeZone: zoneOf(target.user),
    days: result.days.map((day) => ({ ...day, record: serializeRecord(day.record, { includeTelemetry: isOrgAdmin(req) }) })),
    settings: settingsView(settings),
  };
}

/** Everyone the signed-in person may review, with how a given date counted for each. */
export async function getDaily(req, { date, search }) {
  const scope = await reviewScope(req);
  if (!scope.all && !scope.userIds.length) return { date, rows: [], counts: {}, scope: 'none' };
  const organizationId = req.organization.id;
  const settings = await loadSettings(organizationId);
  let members = await activeMembers(organizationId, scope.all ? null : scope.userIds);
  if (search) {
    const needle = search.toLowerCase();
    members = members.filter(({ user }) => user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle));
  }
  const [records, holidays, pending, pendingLeave] = await Promise.all([
    AttendanceRecord.findAll({ where: { organizationId, workDate: date, userId: members.map(({ user }) => user.id) } }),
    holidayMap(organizationId, date, date),
    AttendanceRegularization.findAll({ where: { organizationId, status: 'pending', workDate: date }, attributes: ['userId'] }),
    LeaveRequest.findAll({
      where: { organizationId, status: 'pending', startDate: { [Op.lte]: date }, endDate: { [Op.gte]: date } },
      attributes: ['userId', 'workingDates'],
    }),
  ]);
  const byUser = new Map(records.map((record) => [record.userId, record]));
  const pendingUsers = new Set(pending.map((row) => row.userId));
  const pendingLeaveUsers = new Set(
    pendingLeave.filter((row) => (row.workingDates ?? []).includes(date)).map((row) => row.userId),
  );
  const holiday = holidays.get(date) ?? null;
  const counts = {};
  const rows = members.map(({ user, employedFrom }) => {
    const record = byUser.get(user.id) ?? null;
    const today = localDateTime(zoneOf(user)).date;
    const status = deriveDayStatus({ date, today, record, holiday, settings, employedFrom });
    counts[status] = (counts[status] ?? 0) + 1;
    return {
      user: { id: user.id, name: user.name, email: user.email, avatarColor: user.avatarColor, avatarUrl: user.avatarUrl, title: user.title },
      timeZone: zoneOf(user),
      status,
      record: serializeRecord(record, { includeTelemetry: isOrgAdmin(req) }),
      pendingRegularization: pendingUsers.has(user.id),
      pendingLeave: pendingLeaveUsers.has(user.id),
    };
  });
  return { date, rows, counts, holiday, scope: scope.all ? 'all' : 'team' };
}

/** HR sets or corrects one day for a person; every edit is audited. */
export async function saveRecord(req, body) {
  const organizationId = req.organization.id;
  const [member] = await activeMembers(organizationId, [body.userId]);
  if (!member) throw ApiError.notFound('Person not found in this organization');
  const zone = zoneOf(member.user);
  if (body.workDate > localDateTime(zone).date) throw ApiError.badRequest('You cannot record attendance for a future day');
  if (member.employedFrom && body.workDate < member.employedFrom) throw ApiError.badRequest('That day is before they joined the organization');
  await assertMonthOpen(organizationId, body.workDate);
  const settings = await loadSettings(organizationId);

  const existing = await AttendanceRecord.findOne({ where: { userId: body.userId, workDate: body.workDate } });
  const before = existing ? serializeRecord(existing) : null;
  const values = { organizationId, userId: body.userId, workDate: body.workDate, source: 'manual', workMode: body.workMode ?? existing?.workMode ?? 'office', note: body.note, updatedById: req.user.id };

  if (body.checkIn && body.checkOut) {
    const checkInAt = zonedTimeToUtc(body.workDate, body.checkIn, zone);
    let checkOutAt = zonedTimeToUtc(body.workDate, body.checkOut, zone);
    if (checkOutAt <= checkInAt) checkOutAt = zonedTimeToUtc(addDaysToDate(body.workDate, 1), body.checkOut, zone);
    const outcome = evaluateDay({ checkInAt, checkOutAt, workDate: body.workDate, settings, timeZone: zone });
    Object.assign(values, { checkInAt, checkOutAt, ...outcome, status: body.status ?? outcome.status });
  } else if (body.status) {
    // Marked without times (absent, leave): nothing was worked.
    Object.assign(values, { checkInAt: null, checkOutAt: null, workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0, status: body.status });
  } else {
    throw ApiError.badRequest('Give check-in and check-out times, or a status for the day');
  }

  const record = existing ? await existing.update(values) : await AttendanceRecord.create(values);
  await logWorkspaceAction({
    organizationId,
    actorId: req.user.id,
    action: 'attendance.record_saved',
    targetType: 'user',
    targetId: body.userId,
    meta: { workDate: body.workDate, before, after: serializeRecord(record), note: body.note },
  });
  return serializeRecord(record);
}

export async function removeRecord(req, recordId) {
  const record = await AttendanceRecord.findOne({ where: { id: recordId, organizationId: req.organization.id } });
  if (!record) throw ApiError.notFound('Record not found');
  await assertMonthOpen(req.organization.id, record.workDate);
  await record.destroy();
  await logWorkspaceAction({
    organizationId: req.organization.id,
    actorId: req.user.id,
    action: 'attendance.record_removed',
    targetType: 'user',
    targetId: record.userId,
    meta: { workDate: record.workDate, before: serializeRecord(record) },
  });
}