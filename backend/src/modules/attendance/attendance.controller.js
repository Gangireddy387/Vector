import { ApiError } from '../../shared/errors/api-error.js';
import * as service from './attendance.service.js';
import * as holidayImport from './holiday-import.service.js';
import * as config from './hr-config.service.js';
import { isHr, isOrgAdmin, reportIdsOf } from './hr-access.js';
import * as period from './period.service.js';
import * as leave from './leave.service.js';
import * as regularizations from './regularization.service.js';

const clientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || req.ip || req.socket?.remoteAddress || null;
  return raw ? raw.replace(/^::ffff:/, '') : null;
};

/** What the signed-in person can see: HR tools, Org Admin telemetry, and whether anyone reports to them. */
export const access = async (req, res) => {
  const hr = isHr(req);
  const admin = isOrgAdmin(req);
  const reportCount = hr ? null : (await reportIdsOf(req.organization.id, req.user.id)).length;
  res.json({ hr, admin, reviewer: hr || reportCount > 0 });
};

export const today = async (req, res) => res.json(await service.getToday(await service.selfContext(req)));
export const punchIn = async (req, res) =>
  res.status(201).json({ record: await service.punchIn(await service.selfContext(req), { ...req.body, ip: clientIp(req) }) });
export const punchOut = async (req, res) =>
  res.json({ record: await service.punchOut(await service.selfContext(req), { ...req.body, ip: clientIp(req) }) });
export const calendar = async (req, res) => res.json(await service.getCalendar(req, req.filters));
export const daily = async (req, res) => res.json(await service.getDaily(req, req.filters));
export const saveRecord = async (req, res) => res.json({ record: await service.saveRecord(req, req.body) });
export const removeRecord = async (req, res) => {
  await service.removeRecord(req, req.params.recordId);
  res.status(204).end();
};

export const listRegularizations = async (req, res) => res.json({ regularizations: await regularizations.listRegularizations(req, req.filters) });
export const requestRegularization = async (req, res) =>
  res.status(201).json({ regularization: await regularizations.requestRegularization(await service.selfContext(req), req.body) });
export const submitLateReason = async (req, res) =>
  res.json({ record: await regularizations.submitLateReason(await service.selfContext(req), req.body) });
export const cancelRegularization = async (req, res) =>
  res.json({ regularization: await regularizations.cancelRegularization(await service.selfContext(req), req.params.id) });
export const approveRegularization = async (req, res) => res.json(await regularizations.approveRegularization(req, req.params.id));
export const rejectRegularization = async (req, res) =>
  res.json({ regularization: await regularizations.rejectRegularization(req, req.params.id, req.body) });

export const getSettings = async (req, res) => res.json({ settings: await config.getSettings(req.organization.id) });
export const updateSettings = async (req, res) => res.json({ settings: await config.updateSettings(req, req.body) });
export const listHolidays = async (req, res) => res.json({ holidays: await config.listHolidays(req.organization.id, req.filters.year) });
export const createHoliday = async (req, res) => res.status(201).json({ holiday: await config.createHoliday(req, req.body) });
export const updateHoliday = async (req, res) => res.json({ holiday: await config.updateHoliday(req, req.params.id, req.body) });
export const removeHoliday = async (req, res) => {
  await config.removeHoliday(req, req.params.id);
  res.status(204).end();
};
export const holidayCountries = async (_req, res) => res.json({ countries: await holidayImport.listPublicHolidayCountries() });
export const onlineHolidays = async (req, res) =>
  res.json({ holidays: await holidayImport.fetchOnlineHolidays(req.filters.country, req.filters.year) });
export const parseHolidayUpload = async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Upload a file (.xlsx, .xls, .ods, .csv, .pdf, .odt, .docx, or .txt)');
  const fallbackYear = Number(req.body?.year) || new Date().getFullYear();
  const holidays = await holidayImport.parseHolidayFile(req.file.buffer, req.file.originalname, fallbackYear);
  res.json({ holidays });
};
export const importHolidays = async (req, res) => res.status(201).json(await holidayImport.bulkImportHolidays(req, req.body.holidays));

export const listLateRequests = async (req, res) => res.json({ lateRequests: await regularizations.listLateRequests(req, req.filters) });
export const approveLateRequest = async (req, res) => res.json({ lateRequest: await regularizations.approveLateRequest(req, req.params.id, req.body) });
export const rejectLateRequest = async (req, res) => res.json({ lateRequest: await regularizations.rejectLateRequest(req, req.params.id, req.body) });

export const listLeave = async (req, res) => res.json({ leave: await leave.listLeave(req, req.filters) });
export const leaveBalance = async (req, res) =>
  res.json({ balance: await leave.leaveBalance({ organizationId: req.organization.id, userId: req.user.id, year: req.filters.year }) });
export const previewLeave = async (req, res) => res.json(await leave.previewLeave(await service.selfContext(req), req.filters));
export const requestLeave = async (req, res) => res.status(201).json({ leave: await leave.requestLeave(await service.selfContext(req), req.body) });
export const approveLeave = async (req, res) => res.json({ leave: await leave.approveLeave(req, req.params.id) });
export const rejectLeave = async (req, res) => res.json({ leave: await leave.rejectLeave(req, req.params.id, req.body) });
export const cancelLeave = async (req, res) => res.json({ leave: await leave.cancelLeave(req, req.params.id) });
export const listAway = async (req, res) => res.json({ away: await leave.listAway(req, req.filters) });

export const listPeriods = async (req, res) => res.json({ periods: await period.listPeriods(req, req.filters.year) });
const periodOf = (req) => ({ year: Number(req.params.year), month: Number(req.params.month) });
export const closePeriod = async (req, res) => res.json({ period: await period.closePeriod(req, periodOf(req)) });
export const reopenPeriod = async (req, res) => res.json({ period: await period.reopenPeriod(req, periodOf(req)) });

export const payrollSummary = async (req, res) => {
  const summary = await period.payrollSummary(req.organization.id, req.filters.month);
  if (req.filters.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payroll-hours-${req.filters.month}.csv"`);
    res.send(period.payrollCsv(summary));
    return;
  }
  if (req.filters.format === 'xlsx') {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="payroll-hours-${req.filters.month}.xlsx"`);
    res.send(period.payrollXlsx(summary));
    return;
  }
  if (req.filters.format === 'doc') {
    res.setHeader('Content-Type', 'application/msword; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payroll-hours-${req.filters.month}.doc"`);
    res.send(period.payrollDoc(summary, req.organization.name));
    return;
  }
  res.json({ summary });
};
