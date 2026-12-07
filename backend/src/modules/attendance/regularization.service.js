import { AttendanceRecord, AttendanceRegularization, User } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime, zonedTimeToUtc } from '../../shared/utils/timezone.js';
import { notifyUsers } from '../notifications/notification.service.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import { assertMonthOpen, loadSettings, serializeRecord, zoneOf } from './attendance.service.js';
import { evaluateDay } from './attendance-rules.js';
import { approverIdsFor, assertCanReview, reviewScope } from './hr-access.js';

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
