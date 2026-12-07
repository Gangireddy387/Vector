import { Op } from 'sequelize';
import { HrSetting, OrgHoliday } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { mondayOf } from '../timesheets/timesheet-rules.js';
import { logWorkspaceAction } from '../workspace/workspace-audit.service.js';
import { resolveHrSettings } from './attendance-rules.js';

export async function getSettings(organizationId) {
  return resolveHrSettings(await HrSetting.findOne({ where: { organizationId } }));
}

export async function updateSettings(req, patch) {
  const organizationId = req.organization.id;
  const current = await getSettings(organizationId);
  const next = { ...current, ...patch };
  if (next.halfDayMinutes > next.fullDayMinutes) throw ApiError.badRequest('A half day cannot be longer than a full day');
  if (patch.weeklyOffs) next.weeklyOffs = [...new Set(patch.weeklyOffs)].sort();
  // Timesheet weeks start on Monday, so a start date snaps to that week's Monday.
  if (patch.timesheetsFrom) next.timesheetsFrom = mondayOf(patch.timesheetsFrom);

  const existing = await HrSetting.findOne({ where: { organizationId } });
  const values = { ...next, organizationId };
  if (existing) await existing.update(values);
  else await HrSetting.create(values);
  await logWorkspaceAction({
    organizationId,
    actorId: req.user.id,
    action: 'attendance.settings_updated',
    targetType: 'organization',
    targetId: organizationId,
    meta: { before: current, after: next },
  });
  return next;
}

const serializeHoliday = (row) => ({ id: row.id, date: row.date, name: row.name, isOptional: row.isOptional });

export async function listHolidays(organizationId, year) {
  const rows = await OrgHoliday.findAll({
    where: { organizationId, date: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } },
    order: [['date', 'ASC']],
  });
  return rows.map(serializeHoliday);
}

export async function createHoliday(req, body) {
  const row = await OrgHoliday.create({ organizationId: req.organization.id, ...body });
  await logWorkspaceAction({ organizationId: req.organization.id, actorId: req.user.id, action: 'attendance.holiday_added', targetType: 'holiday', targetId: row.id, meta: body });
  return serializeHoliday(row);
}

async function loadHoliday(organizationId, id) {
  const row = await OrgHoliday.findOne({ where: { id, organizationId } });
  if (!row) throw ApiError.notFound('Holiday not found');
  return row;
}

export async function updateHoliday(req, id, patch) {
  const row = await loadHoliday(req.organization.id, id);
  await row.update(patch);
  await logWorkspaceAction({ organizationId: req.organization.id, actorId: req.user.id, action: 'attendance.holiday_updated', targetType: 'holiday', targetId: id, meta: patch });
  return serializeHoliday(row);
}

export async function removeHoliday(req, id) {
  const row = await loadHoliday(req.organization.id, id);
  await row.destroy();
  await logWorkspaceAction({ organizationId: req.organization.id, actorId: req.user.id, action: 'attendance.holiday_removed', targetType: 'holiday', targetId: id, meta: serializeHoliday(row) });
}
