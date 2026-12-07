import * as service from './attendance.service.js';
import * as config from './hr-config.service.js';
import { isHr, reportIdsOf } from './hr-access.js';
import * as period from './period.service.js';
import * as regularizations from './regularization.service.js';

/** What the signed-in person can see: HR tools, and whether anyone reports to them. */
export const access = async (req, res) => {
  const hr = isHr(req);
  const reportCount = hr ? null : (await reportIdsOf(req.organization.id, req.user.id)).length;
  res.json({ hr, reviewer: hr || reportCount > 0 });
};

export const today = async (req, res) => res.json(await service.getToday(await service.selfContext(req)));
export const punchIn = async (req, res) => res.status(201).json({ record: await service.punchIn(await service.selfContext(req), req.body) });
export const punchOut = async (req, res) => res.json({ record: await service.punchOut(await service.selfContext(req)) });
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
  res.json({ summary });
};
