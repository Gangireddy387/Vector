import { Op } from 'sequelize';
import { AttendanceRecord, AttendanceRegularization, Timesheet, User } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime, zonedTimeToUtc } from '../../shared/utils/timezone.js';
import { notifyUsers } from '../notifications/notification.service.js';
import { mondayOf } from '../timesheets/timesheet-rules.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import { assertMonthOpen, loadSettings, serializeRecord, zoneOf } from './attendance.service.js';
import { evaluateDay, weekdayOf } from './attendance-rules.js';
import { approverIdsFor, assertCanReview, hrAdminIdsFor, isHr, isOrgAdmin, reviewScope } from './hr-access.js';

const WITH_PEOPLE = [
  { model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES },
  { model: User, as: 'reviewedBy', attributes: USER_SUMMARY_ATTRIBUTES },
];

export const serializeRegularization = (row) => ({
  id: row.id,
  userId: row.userId,
  user: row.user ?? null,
  workDate: row.workDate,
  checkInAt: row.checkInAt,
  checkOutAt: row.checkOutAt,
  reason: row.reason,
  status: row.status,
  reviewedBy: row.reviewedBy ?? null,
  reviewedAt: row.reviewedAt,
  reviewNote: row.reviewNote,
  createdAt: row.createdAt,
});

const load = async (organizationId, id) => {
  const row = await AttendanceRegularization.findOne({ where: { id, organizationId }, include: WITH_PEOPLE });
  if (!row) throw ApiError.notFound('Request not found');
  return row;
};

/** `view=mine` is your own requests; `view=team` is everyone you may review (HR: everyone). */
export async function listRegularizations(req, { view, status }) {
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
  const rows = await AttendanceRegularization.findAll({ where, include: WITH_PEOPLE, order: [['createdAt', 'DESC']], limit: 200 });
  return rows.map(serializeRegularization);
}

export async function requestRegularization({ user, organizationId, employedFrom }, body, now = new Date()) {
  const settings = await loadSettings(organizationId);
  const zone = zoneOf(user);
  const today = localDateTime(zone, now).date;
  if (body.workDate > today) throw ApiError.badRequest('You can only correct today or a past day');
  if (body.workDate < addDaysToDate(today, -settings.regularizationWindowDays)) {
    throw ApiError.badRequest(`You can only correct the last ${settings.regularizationWindowDays} days`);
  }
  if (employedFrom && body.workDate < employedFrom) throw ApiError.badRequest('That day is before you joined the organization');
  await assertMonthOpen(organizationId, body.workDate);

  const checkInAt = zonedTimeToUtc(body.workDate, body.checkIn, zone);
  let checkOutAt = zonedTimeToUtc(body.workDate, body.checkOut, zone);
  if (checkOutAt <= checkInAt) checkOutAt = zonedTimeToUtc(addDaysToDate(body.workDate, 1), body.checkOut, zone);
  if (checkOutAt > now) throw ApiError.badRequest('Check-out cannot be in the future');

  const duplicate = await AttendanceRegularization.findOne({ where: { userId: user.id, workDate: body.workDate, status: 'pending' } });
  if (duplicate) throw ApiError.conflict('You already have a pending request for that day');

  const row = await AttendanceRegularization.create({
    organizationId,
    userId: user.id,
    workDate: body.workDate,
    checkInAt,
    checkOutAt,
    reason: body.reason,
  });
  const approvers = await approverIdsFor(organizationId, user.id);
  await notifyUsers({
    userIds: approvers,
    actorId: user.id,
    type: 'attendance_regularization',
    title: `${user.name} asked to correct ${body.workDate}`,
    body: body.reason,
    link: '/attendance/team?tab=requests',
  });
  return serializeRegularization(await load(organizationId, row.id));
}

/**
 * The person explains why they were late on a day they punched in late. Only Org Admin and HR
 * can review/approve late requests (never team leads); approving adds the late hours with notes
 * to the person's timesheet for that week.
 */
export async function submitLateReason({ user, organizationId }, { workDate, reason }) {
  const date = workDate ?? localDateTime(zoneOf(user)).date;
  const record = await AttendanceRecord.findOne({ where: { userId: user.id, workDate: date } });
  if (!record?.checkInAt) throw ApiError.badRequest('There is no check-in on that day to explain');
  if (!(record.lateMinutes > 0)) throw ApiError.badRequest('You were not late on that day');
  await record.update({
    lateReason: reason,
    lateReasonAt: new Date(),
    lateReasonStatus: 'pending',
    lateReasonReviewedById: null,
    lateReasonReviewedAt: null,
    lateReasonReviewNote: null,
  });
  // Notify Org Admins only (not team leads).
  const admins = await hrAdminIdsFor(organizationId, { excludeUserId: user.id });
  if (admins.length) {
    await notifyUsers({
      userIds: admins,
      actorId: user.id,
      type: 'attendance_regularization',
      title: `${user.name} was ${record.lateMinutes} min late on ${date}`,
      body: reason,
      link: '/attendance/team?tab=requests',
    });
  }
  return serializeRecord(record);
}

const serializeLateRequest = (record) => ({
  id: record.id,
  userId: record.userId,
  user: record.user ?? null,
  workDate: record.workDate,
  checkInAt: record.checkInAt,
  lateMinutes: record.lateMinutes,
  lateReason: record.lateReason,
  lateReasonAt: record.lateReasonAt,
  lateReasonStatus: record.lateReasonStatus ?? 'pending',
  lateReasonReviewedAt: record.lateReasonReviewedAt ?? null,
  lateReasonReviewNote: record.lateReasonReviewNote ?? null,
});

/** Only Org Admin and HR can view late-arrival requests. */
export async function listLateRequests(req, { status } = {}) {
  if (!isHr(req)) throw ApiError.forbidden('Only Org Admin and HR can review late requests');
  const where = {
    organizationId: req.organization.id,
    lateReason: { [Op.ne]: null },
  };
  if (status === 'pending') {
    where.lateReasonStatus = { [Op.or]: ['pending', null] };
  } else if (status) {
    where.lateReasonStatus = status;
  }
  const rows = await AttendanceRecord.findAll({
    where,
    include: [{ model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES }],
    order: [['lateReasonAt', 'DESC']],
    limit: 200,
  });
  return rows.map(serializeLateRequest);
}

/**
 * Only Org Admin and HR can approve late requests (including their own if they were late).
 * Approving automatically adds the late hours with notes to that week's timesheet so it is clear.
 */
export async function approveLateRequest(req, id, { note } = {}) {
  if (!isHr(req)) throw ApiError.forbidden('Only Org Admin and HR can approve late requests');
  const organizationId = req.organization.id;
  const record = await AttendanceRecord.findOne({
    where: { id, organizationId },
    include: [{ model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES }],
  });
  if (!record || !record.lateReason) throw ApiError.notFound('Late request not found');
  if (record.userId === req.user.id && !isOrgAdmin(req)) {
    throw ApiError.forbidden('Only an Organization Admin can approve their own late request');
  }
  if (record.lateReasonStatus === 'approved') throw ApiError.conflict('This late request was already approved');

  await record.update({
    lateReasonStatus: 'approved',
    lateReasonReviewedById: req.user.id,
    lateReasonReviewedAt: new Date(),
    lateReasonReviewNote: note ?? null,
  });

  // Add approved late hours with notes to the person's timesheet for that week.
  const weekStart = mondayOf(record.workDate);
  const day = (weekdayOf(record.workDate) + 6) % 7;
  const existingSheet = await Timesheet.findOne({ where: { organizationId, userId: record.userId, weekStart } });
  const prevEntries = Array.isArray(existingSheet?.entries) ? existingSheet.entries : [];
  const filtered = prevEntries.filter((e) => !(e.day === day && e.project === 'Late Arrival'));
  const entryNote = `Late ${record.lateMinutes}m — ${record.lateReason}${note ? ` (Note: ${note})` : ''}`.slice(0, 500);
  const nextEntries = [
    ...filtered,
    {
      day,
      projectId: null,
      project: 'Late Arrival',
      activity: 'Late Hours (Approved)',
      start: null,
      end: null,
      minutes: record.lateMinutes,
      note: entryNote,
    },
  ];
  const totalMinutes = nextEntries.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0);
  if (existingSheet) {
    await existingSheet.update({ entries: nextEntries, totalMinutes });
  } else {
    await Timesheet.create({
      organizationId,
      userId: record.userId,
      weekStart,
      status: 'draft',
      entries: nextEntries,
      totalMinutes,
    });
  }

  if (record.userId !== req.user.id) {
    await notifyUsers({
      userIds: [record.userId],
      actorId: req.user.id,
      type: 'attendance_regularization',
      title: `Your late arrival on ${record.workDate} was approved`,
      body: `${record.lateMinutes} min added to your timesheet with notes.`,
      link: `/timesheets?week=${weekStart}`,
    });
  }
  return serializeLateRequest(record);
}

/** Only Org Admin and HR can reject late requests. */
export async function rejectLateRequest(req, id, { note } = {}) {
  if (!isHr(req)) throw ApiError.forbidden('Only Org Admin and HR can reject late requests');
  const organizationId = req.organization.id;
  const record = await AttendanceRecord.findOne({
    where: { id, organizationId },
    include: [{ model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES }],
  });
  if (!record || !record.lateReason) throw ApiError.notFound('Late request not found');
  if (record.userId === req.user.id && !isOrgAdmin(req)) {
    throw ApiError.forbidden('Only an Organization Admin can decide their own late request');
  }
  if (record.lateReasonStatus && record.lateReasonStatus !== 'pending') throw ApiError.conflict('This late request was already decided');

  await record.update({
    lateReasonStatus: 'rejected',
    lateReasonReviewedById: req.user.id,
    lateReasonReviewedAt: new Date(),
    lateReasonReviewNote: note ?? null,
  });

  if (record.userId !== req.user.id) {
    await notifyUsers({
      userIds: [record.userId],
      actorId: req.user.id,
      type: 'attendance_regularization',
      title: `Your late arrival reason for ${record.workDate} was not approved`,
      body: note ?? null,
      link: '/attendance',
    });
  }
  return serializeLateRequest(record);
}

export async function cancelRegularization({ user, organizationId }, id) {
  const row = await load(organizationId, id);
  if (row.userId !== user.id) throw ApiError.forbidden('Only the person who asked can cancel');
  if (row.status !== 'pending') throw ApiError.conflict('Only pending requests can be cancelled');
  await row.update({ status: 'cancelled' });
  return serializeRegularization(row);
}

export async function approveRegularization(req, id) {
  const organizationId = req.organization.id;
  const row = await load(organizationId, id);
  await assertCanReview(req, row.userId);
  if (row.status !== 'pending') throw ApiError.conflict('This request was already decided');
  await assertMonthOpen(organizationId, row.workDate);
  const settings = await loadSettings(organizationId);
  const outcome = evaluateDay({ checkInAt: row.checkInAt, checkOutAt: row.checkOutAt, workDate: row.workDate, settings, timeZone: zoneOf(row.user) });
  const values = {
    organizationId,
    userId: row.userId,
    workDate: row.workDate,
    checkInAt: row.checkInAt,
    checkOutAt: row.checkOutAt,
    ...outcome,
    source: 'regularized',
    note: row.reason,
    updatedById: req.user.id,
  };
  const existing = await AttendanceRecord.findOne({ where: { userId: row.userId, workDate: row.workDate } });
  const record = existing ? await existing.update(values) : await AttendanceRecord.create(values);
  await row.update({ status: 'approved', reviewedById: req.user.id, reviewedAt: new Date() });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'attendance_regularization',
    title: `Your correction for ${row.workDate} was approved`,
    link: '/attendance',
  });
  return { regularization: serializeRegularization(await load(organizationId, id)), record: serializeRecord(record) };
}

export async function rejectRegularization(req, id, { note }) {
  const organizationId = req.organization.id;
  const row = await load(organizationId, id);
  await assertCanReview(req, row.userId);
  if (row.status !== 'pending') throw ApiError.conflict('This request was already decided');
  await row.update({ status: 'rejected', reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: note ?? null });
  await notifyUsers({
    userIds: [row.userId],
    actorId: req.user.id,
    type: 'attendance_regularization',
    title: `Your correction for ${row.workDate} was not approved`,
    body: note ?? null,
    link: '/attendance',
  });
  return serializeRegularization(await load(organizationId, id));
}
