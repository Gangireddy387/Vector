import { Op } from 'sequelize';
import { AttendanceRecord, LeaveRequest, User } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime } from '../../shared/utils/timezone.js';
import { notifyUsers } from '../notifications/notification.service.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import { datesInYear, leaveWorkingDates } from './attendance-rules.js';
import { assertMonthOpen, holidayMap, loadSettings, zoneOf } from './attendance.service.js';
import { approverIdsFor, assertCanReview, isOrgAdmin, reviewScope } from './hr-access.js';

/** Leads, heads and HR decide leave. An organization admin may also decide their own, so a one-person workspace is not stuck. */
async function assertCanDecideLeave(req, targetUserId) {
  if (targetUserId === req.user.id) {
    if (!isOrgAdmin(req)) throw ApiError.forbidden('You cannot review your own request');
    return;
  }
  await assertCanReview(req, targetUserId);
}

const WITH_PEOPLE = [
  { model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES },
  { model: User, as: 'reviewedBy', attributes: USER_SUMMARY_ATTRIBUTES },
];

const MAX_SPAN_DAYS = 62;
const MAX_AHEAD_DAYS = 365;

export const serializeLeave = (row) => ({
  id: row.id,
  userId: row.userId,
  user: row.user ?? null,
  startDate: row.startDate,
  endDate: row.endDate,
  type: row.type,
  reason: row.reason,
  days: row.days,
  workingDates: row.workingDates ?? [],
  status: row.status,
  reviewedBy: row.reviewedBy ?? null,
  reviewedAt: row.reviewedAt,
  reviewNote: row.reviewNote,
  createdAt: row.createdAt,
});

const load = async (organizationId, id) => {
  const row = await LeaveRequest.findOne({ where: { id, organizationId }, include: WITH_PEOPLE });
  if (!row) throw ApiError.notFound('Leave request not found');
  return row;
};

const spanDays = (start, end) => {
  let count = 0;
  for (let date = start; date <= end; date = addDaysToDate(date, 1)) count += 1;
  return count;
};

async function workingDatesFor(organizationId, startDate, endDate) {
  const settings = await loadSettings(organizationId);
  const holidays = await holidayMap(organizationId, startDate, endDate);
  return { settings, workingDates: leaveWorkingDates(startDate, endDate, settings, holidays) };
}

/** Paid days already promised this year: pending requests reserve the balance, approved ones spend it. */
async function paidDaysUsed(organizationId, userId, year, { exceptId = null } = {}) {
  const rows = await LeaveRequest.findAll({
    where: {
      organizationId,
      userId,
      type: 'paid',
      status: { [Op.in]: ['pending', 'approved'] },
      startDate: { [Op.lte]: `${year}-12-31` },
      endDate: { [Op.gte]: `${year}-01-01` },
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
    attributes: ['workingDates'],
  });
  return rows.reduce((sum, row) => sum + datesInYear(row.workingDates ?? [], year), 0);
}

export async function leaveBalance({ organizationId, userId, year }) {
  const settings = await loadSettings(organizationId);
  const entitlement = settings.annualPaidLeaveDays;
  const used = await paidDaysUsed(organizationId, userId, year);
  return {
    year,
    entitlement,
    used,
    remaining: Math.max(0, entitlement - used),
  };
}

async function assertRangeOpen(organizationId, workingDates) {
  const months = [...new Set(workingDates.map((date) => date.slice(0, 7)))];
  for (const month of months) await assertMonthOpen(organizationId, `${month}-01`);
}

async function assertDaysFree(userId, workingDates) {
  if (!workingDates.length) return;
  const records = await AttendanceRecord.findAll({
    where: { userId, workDate: { [Op.in]: workingDates } },
  });
  for (const record of records) {
    if (record.checkInAt) throw ApiError.conflict(`You already checked in on ${record.workDate}. Correct that day instead of asking for leave.`);
    if (record.status === 'leave' || record.status === 'unpaid_leave') {
      throw ApiError.conflict(`${record.workDate} is already marked as leave.`);
    }
  }
}

async function assertNoOverlap(userId, startDate, endDate, exceptId = null) {
  const clash = await LeaveRequest.findOne({
    where: {
      userId,
      status: { [Op.in]: ['pending', 'approved'] },
      startDate: { [Op.lte]: endDate },
      endDate: { [Op.gte]: startDate },
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
  });
  if (clash) throw ApiError.conflict('That range overlaps leave you already asked for.');
}

/** `view=mine` is your own requests; `view=team` is everyone you may review (HR: everyone). */
export async function listLeave(req, { view, status }) {
  const organizationId = req.organization.id;
  const where = { organizationId };
  if (status) where.status = status;
  if (view === 'team') {
    const scope = await reviewScope(req);
    if (!scope.all) {
      if (!scope.userIds.length) return [];
      where.userId = scope.userIds;
    }
  } else {
    where.userId = req.user.id;
  }
  const rows = await LeaveRequest.findAll({ where, include: WITH_PEOPLE, order: [['createdAt', 'DESC']], limit: 200 });
  return rows.map(serializeLeave);
}

export async function previewLeave({ user, organizationId, employedFrom }, { startDate, endDate, type }) {
  const today = localDateTime(zoneOf(user)).date;
  if (endDate < startDate) throw ApiError.badRequest('The last day cannot be before the first day');
  if (spanDays(startDate, endDate) > MAX_SPAN_DAYS) throw ApiError.badRequest(`Ask for at most ${MAX_SPAN_DAYS} days at a time`);
  if (employedFrom && startDate < employedFrom) throw ApiError.badRequest('Leave cannot start before you joined the organization');
  const { workingDates } = await workingDatesFor(organizationId, startDate, endDate);
  const year = Number(startDate.slice(0, 4));
  const balance = await leaveBalance({ organizationId, userId: user.id, year });
  const needed = type === 'paid' ? datesInYear(workingDates, year) : 0;
  return {
    startDate,
    endDate,
    type,
    today,
    days: workingDates.length,
    workingDates,
    balance,
    enoughBalance: type !== 'paid' || needed <= balance.remaining,
  };
}

export async function requestLeave({ user, organizationId, employedFrom }, body, now = new Date()) {
  const zone = zoneOf(user);
  const today = localDateTime(zone, now).date;
  const { startDate, endDate, type, reason } = body;
  if (endDate < startDate) throw ApiError.badRequest('The last day cannot be before the first day');
  if (spanDays(startDate, endDate) > MAX_SPAN_DAYS) throw ApiError.badRequest(`Ask for at most ${MAX_SPAN_DAYS} days at a time`);
  if (endDate < addDaysToDate(today, -((await loadSettings(organizationId)).regularizationWindowDays))) {
    throw ApiError.badRequest('That leave is too far in the past to request');
  }
  if (startDate > addDaysToDate(today, MAX_AHEAD_DAYS)) throw ApiError.badRequest('Leave can be asked for up to a year ahead');
  if (employedFrom && startDate < employedFrom) throw ApiError.badRequest('Leave cannot start before you joined the organization');

  const { settings, workingDates } = await workingDatesFor(organizationId, startDate, endDate);
  if (!workingDates.length) throw ApiError.badRequest('Those dates are only weekends or holidays, so there is no leave to take');
  await assertRangeOpen(organizationId, workingDates);
  await assertNoOverlap(user.id, startDate, endDate);
  await assertDaysFree(user.id, workingDates);

  if (type === 'paid') {
    const years = [...new Set(workingDates.map((date) => Number(date.slice(0, 4))))];
    for (const year of years) {
      const used = await paidDaysUsed(organizationId, user.id, year);
      const needed = datesInYear(workingDates, year);
      if (used + needed > settings.annualPaidLeaveDays) {
        throw ApiError.badRequest(
          `You have ${Math.max(0, settings.annualPaidLeaveDays - used)} paid leave day${settings.annualPaidLeaveDays - used === 1 ? '' : 's'} left in ${year}`,
        );
      }
    }
  }

  const row = await LeaveRequest.create({
    organizationId,
    userId: user.id,
    startDate,
    endDate,
    type,
    reason,
    days: workingDates.length,
    workingDates,
  });
  const approvers = await approverIdsFor(organizationId, user.id);
  await notifyUsers({
    userIds: approvers,
    actorId: user.id,
    type: 'attendance_leave',
    title: `${user.name} asked for ${workingDates.length} day${workingDates.length === 1 ? '' : 's'} of ${type} leave`,
    body: `${startDate}${endDate !== startDate ? ` to ${endDate}` : ''}: ${reason}`,
    link: '/attendance/team?tab=leave',
  });
  return serializeLeave(await load(organizationId, row.id));
}

async function writeLeaveDays(row, reviewerId) {
  const status = row.type === 'unpaid' ? 'unpaid_leave' : 'leave';
  for (const workDate of row.workingDates ?? []) {
    await assertMonthOpen(row.organizationId, workDate);
    const existing = await AttendanceRecord.findOne({ where: { userId: row.userId, workDate } });
    if (existing?.checkInAt) {
      throw ApiError.conflict(`${row.user?.name ?? 'They'} already checked in on ${workDate}. Reject this leave or ask them to correct the day.`);
    }
    const values = {
      organizationId: row.organizationId,
      userId: row.userId,
      workDate,
      checkInAt: null,
      checkOutAt: null,
      workedMinutes: 0,
      lateMinutes: 0,
      overtimeMinutes: 0,
      status,
      source: 'leave',
      note: row.reason,
      updatedById: reviewerId,
    };
    if (existing) await existing.update(values);
    else await AttendanceRecord.create(values);
  }
}

async function clearLeaveDays(row) {
  const dates = row.workingDates ?? [];
  if (!dates.length) return;
  for (const workDate of dates) await assertMonthOpen(row.organizationId, workDate);
  await AttendanceRecord.destroy({
    where: { userId: row.userId, workDate: { [Op.in]: dates }, source: 'leave' },
  });
}

export async function approveLeave(req, id) {
  const organizationId = req.organization.id;
  const row = await load(organizationId, id);
  await assertCanDecideLeave(req, row.userId);
  if (row.status !== 'pending') throw ApiError.conflict('This request was already decided');
  await writeLeaveDays(row, req.user.id);
  await row.update({ status: 'approved', reviewedById: req.user.id, reviewedAt: new Date() });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'attendance_leave',
    title: `Your leave from ${row.startDate} was approved`,
    body: row.startDate === row.endDate ? row.startDate : `${row.startDate} to ${row.endDate}`,
    link: '/attendance',
  });
  return serializeLeave(await load(organizationId, id));
}

export async function rejectLeave(req, id, { note }) {
  const organizationId = req.organization.id;
  const row = await load(organizationId, id);
  await assertCanDecideLeave(req, row.userId);
  if (row.status !== 'pending') throw ApiError.conflict('This request was already decided');
  await row.update({ status: 'rejected', reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: note ?? null });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'attendance_leave',
    title: `Your leave from ${row.startDate} was not approved`,
    body: note ?? null,
    link: '/attendance',
  });
  return serializeLeave(await load(organizationId, id));
}

export async function cancelLeave(req, id) {
  const organizationId = req.organization.id;
  const row = await load(organizationId, id);
  const today = localDateTime(zoneOf(req.user)).date;
  const own = row.userId === req.user.id;

  if (row.status === 'pending') {
    if (!own) throw ApiError.forbidden('Only the person who asked can cancel a pending request');
    await row.update({ status: 'cancelled' });
    return serializeLeave(await load(organizationId, id));
  }

  if (row.status !== 'approved') throw ApiError.conflict('Only pending or approved leave can be cancelled');

  if (own) {
    if (row.startDate <= today) throw ApiError.badRequest('Leave that has already started can only be cancelled by your lead or HR');
  } else {
    await assertCanDecideLeave(req, row.userId);
  }

  await clearLeaveDays(row);
  await row.update({ status: 'cancelled', reviewedById: own ? row.reviewedById : req.user.id, reviewedAt: new Date() });
  if (!own) {
    await notifyUsers({
      userIds: [row.userId],
      actorId: req.user.id,
      type: 'attendance_leave',
      title: `Your leave from ${row.startDate} was cancelled`,
      link: '/attendance',
    });
  }
  return serializeLeave(await load(organizationId, id));
}

/** Approved leave overlapping a date range, for people the signed-in reviewer can see. */
export async function listAway(req, { from, to }) {
  const scope = await reviewScope(req);
  if (!scope.all && !scope.userIds.length) return [];
  const where = {
    organizationId: req.organization.id,
    status: 'approved',
    startDate: { [Op.lte]: to },
    endDate: { [Op.gte]: from },
  };
  if (!scope.all) where.userId = scope.userIds;
  const rows = await LeaveRequest.findAll({
    where,
    include: [{ model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES }],
    order: [
      ['startDate', 'ASC'],
      ['createdAt', 'ASC'],
    ],
    limit: 200,
  });
  return rows.map(serializeLeave);
}
