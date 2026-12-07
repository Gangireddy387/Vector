import { Op } from 'sequelize';
import { AttendancePeriod, AttendanceRecord, AttendanceRegularization, Timesheet, User } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate, localDateTime } from '../../shared/utils/timezone.js';
import { entryDate, mondayOf, timesheetGaps, weekDates } from '../timesheets/timesheet-rules.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import { logWorkspaceAction } from '../workspace/workspace-audit.service.js';
import { holidayMap, loadSettings, zoneOf } from './attendance.service.js';
import { deriveDayStatus, monthDates, parseMonth, summarizeDays } from './attendance-rules.js';
import { activeMembers } from './hr-access.js';

const round1 = (value) => Math.round(value * 10) / 10;
const hours = (minutes) => round1(minutes / 60);

/** Days that were expected to be worked, so a missed timesheet week can cost them. */
const WORKING = ['present', 'half_day', 'absent', 'missed_punch', 'in_progress', 'upcoming'];
const WORKED = ['present', 'half_day', 'missed_punch', 'in_progress'];
const dayLop = (status) => (status === 'absent' || status === 'unpaid_leave' ? 1 : status === 'half_day' ? 0.5 : 0);

/**
 * Everyone's month ready for payroll: attendance totals, loss-of-pay days and payable days, approved timesheet hours,
 * and warnings HR should look at first. Live numbers until HR closes the month.
 */
export async function payrollSummary(organizationId, month, now = new Date()) {
  const { year, month: monthNumber } = parseMonth(month);
  const { start, end, dates } = monthDates(year, monthNumber);
  const settings = await loadSettings(organizationId);
  const members = await activeMembers(organizationId);
  const userIds = members.map(({ user }) => user.id);

  const firstWeek = mondayOf(start);
  const weekStarts = [];
  for (let week = firstWeek; week <= end; week = addDaysToDate(week, 7)) weekStarts.push(week);

  const [records, holidays, period, sheets] = await Promise.all([
    AttendanceRecord.findAll({ where: { organizationId, userId: userIds, workDate: { [Op.between]: [start, end] } } }),
    holidayMap(organizationId, start, end),
    AttendancePeriod.findOne({ where: { organizationId, year, month: monthNumber }, include: [{ model: User, as: 'closedBy', attributes: USER_SUMMARY_ATTRIBUTES }] }),
    Timesheet.findAll({ where: { organizationId, userId: userIds, weekStart: weekStarts } }),
  ]);

  const recordsByUser = new Map();
  records.forEach((record) => {
    const list = recordsByUser.get(record.userId) ?? [];
    list.push(record);
    recordsByUser.set(record.userId, list);
  });
  const sheetsByUser = new Map();
  sheets.forEach((sheet) => {
    const list = sheetsByUser.get(sheet.userId) ?? [];
    list.push(sheet);
    sheetsByUser.set(sheet.userId, list);
  });

  const rows = members.map(({ user, employedFrom }) => {
    const byDate = new Map((recordsByUser.get(user.id) ?? []).map((record) => [record.workDate, record]));
    const today = localDateTime(zoneOf(user), now).date;
    const days = dates.map((date) => {
      const record = byDate.get(date) ?? null;
      return { date, record, status: deriveDayStatus({ date, today, record, holiday: holidays.get(date) ?? null, settings, employedFrom }) };
    });
    const base = summarizeDays(days);
    const statusByDate = new Map(days.map((day) => [day.date, day.status]));

    const sheetByWeek = new Map((sheetsByUser.get(user.id) ?? []).map((sheet) => [sheet.weekStart, sheet]));
    const weeks = weekStarts.map((weekStart) => ({
      weekStart,
      workingDays: weekDates(weekStart).filter((date) => WORKING.includes(statusByDate.get(date))).length,
      status: sheetByWeek.get(weekStart)?.status ?? null,
    }));
    const gaps = timesheetGaps({ weeks, settings, today });

    let timesheetLopDays = 0;
    if (settings.timesheetMissedAction === 'lop') {
      for (const weekStart of gaps.missed) {
        for (const date of weekDates(weekStart)) {
          const status = statusByDate.get(date);
          if (WORKED.includes(status)) timesheetLopDays += 1 - dayLop(status);
        }
      }
    }

    let approvedMinutes = 0;
    let pendingMinutes = 0;
    for (const sheet of sheetsByUser.get(user.id) ?? []) {
      for (const entry of sheet.entries ?? []) {
        const date = entryDate(sheet.weekStart, entry);
        if (date < start || date > end) continue;
        if (sheet.status === 'approved') approvedMinutes += entry.minutes;
        else if (sheet.status === 'submitted') pendingMinutes += entry.minutes;
      }
    }

    const lopDays = base.lopDays + timesheetLopDays;
    const warnings = [];
    if (base.missedPunch) warnings.push(`${base.missedPunch} missed punch${base.missedPunch > 1 ? 'es' : ''} counted as worked`);
    if (gaps.missed.length) warnings.push(`${gaps.missed.length} timesheet week${gaps.missed.length > 1 ? 's' : ''} missing${settings.timesheetMissedAction === 'lop' ? ' (counted as loss of pay)' : ''}`);
    if (gaps.pending.length) warnings.push(`${gaps.pending.length} timesheet${gaps.pending.length > 1 ? 's' : ''} awaiting approval`);

    return {
      user: { id: user.id, name: user.name, email: user.email, title: user.title },
      employedDays: base.employedDays,
      present: base.present,
      halfDay: base.halfDay,
      absent: base.absent,
      leave: base.leave,
      unpaidLeave: base.unpaidLeave,
      holiday: base.holiday,
      weeklyOff: base.weeklyOff,
      missedPunch: base.missedPunch,
      late: base.late,
      remote: base.remote,
      workedHours: hours(base.workedMinutes),
      overtimeHours: hours(base.overtimeMinutes),
      attendanceLopDays: base.lopDays,
      timesheetLopDays,
      lopDays,
      payableDays: Math.max(0, base.employedDays - lopDays),
      timesheetApprovedHours: hours(approvedMinutes),
      timesheetPendingHours: hours(pendingMinutes),
      missedTimesheetWeeks: gaps.missed,
      pendingTimesheetWeeks: gaps.pending,
      warnings,
    };
  });

  const totals = rows.reduce(
    (sum, row) => ({
      employees: sum.employees + 1,
      present: sum.present + row.present,
      halfDay: sum.halfDay + row.halfDay,
      absent: sum.absent + row.absent,
      leave: sum.leave + row.leave,
      unpaidLeave: sum.unpaidLeave + row.unpaidLeave,
      missedPunch: sum.missedPunch + row.missedPunch,
      late: sum.late + row.late,
      overtimeHours: round1(sum.overtimeHours + row.overtimeHours),
      lopDays: sum.lopDays + row.lopDays,
      withWarnings: sum.withWarnings + (row.warnings.length ? 1 : 0),
    }),
    { employees: 0, present: 0, halfDay: 0, absent: 0, leave: 0, unpaidLeave: 0, missedPunch: 0, late: 0, overtimeHours: 0, lopDays: 0, withWarnings: 0 },
  );

  return {
    month,
    start,
    end,
    closed: Boolean(period),
    closedAt: period?.closedAt ?? null,
    closedBy: period?.closedBy ?? null,
    settings: { timesheetsRequired: settings.timesheetsRequired, timesheetMissedAction: settings.timesheetMissedAction },
    rows,
    totals,
  };
}

const CSV_COLUMNS = [
  ['Employee', (row) => row.user.name],
  ['Email', (row) => row.user.email],
  ['Employed days', (row) => row.employedDays],
  ['Present days', (row) => row.present],
  ['Half days', (row) => row.halfDay],
  ['Absent days', (row) => row.absent],
  ['Paid leave days', (row) => row.leave],
  ['Unpaid leave days', (row) => row.unpaidLeave],
  ['Holidays', (row) => row.holiday],
  ['Weekly offs', (row) => row.weeklyOff],
  ['Missed punches', (row) => row.missedPunch],
  ['Late days', (row) => row.late],
  ['Remote days', (row) => row.remote],
  ['Worked hours', (row) => row.workedHours],
  ['Overtime hours', (row) => row.overtimeHours],
  ['Attendance LOP days', (row) => row.attendanceLopDays],
  ['Timesheet LOP days', (row) => row.timesheetLopDays],
  ['Total LOP days', (row) => row.lopDays],
  ['Payable days', (row) => row.payableDays],
  ['Timesheet hours (approved)', (row) => row.timesheetApprovedHours],
  ['Timesheet hours (awaiting approval)', (row) => row.timesheetPendingHours],
  ['Missing timesheet weeks', (row) => row.missedTimesheetWeeks.join(' ')],
  ['Warnings', (row) => row.warnings.join('; ')],
];

const csvCell = (value) => {
  const text = String(value ?? '');
  // Spreadsheet apps run text starting with these as formulas; a leading quote keeps it text.
  const safe = /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The payroll summary as CSV (with a byte-order mark so Excel opens it as UTF-8). */
export function payrollCsv(summary) {
  const lines = [CSV_COLUMNS.map(([title]) => csvCell(title)).join(',')];
  for (const row of summary.rows) lines.push(CSV_COLUMNS.map(([, read]) => csvCell(read(row))).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** The 12 months of a year with whether each is closed, over, and what is still blocking it. */
export async function listPeriods(req, year) {
  const organizationId = req.organization.id;
  const today = localDateTime(zoneOf(req.user)).date;
  const [periods, pending] = await Promise.all([
    AttendancePeriod.findAll({ where: { organizationId, year }, include: [{ model: User, as: 'closedBy', attributes: USER_SUMMARY_ATTRIBUTES }] }),
    AttendanceRegularization.findAll({ where: { organizationId, status: 'pending', workDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } }, attributes: ['workDate'] }),
  ]);
  const periodByMonth = new Map(periods.map((period) => [period.month, period]));
  const pendingByMonth = new Map();
  pending.forEach((row) => {
    const month = Number(row.workDate.slice(5, 7));
    pendingByMonth.set(month, (pendingByMonth.get(month) ?? 0) + 1);
  });
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const { end } = monthDates(year, month);
    const period = periodByMonth.get(month);
    return {
      year,
      month,
      closed: Boolean(period),
      closedAt: period?.closedAt ?? null,
      closedBy: period?.closedBy ?? null,
      summary: period?.summary ?? null,
      ended: end < today,
      pendingRegularizations: pendingByMonth.get(month) ?? 0,
    };
  });
}

/** Locks a finished month: no more punches, corrections or edits, and the totals are saved for payroll. */
export async function closePeriod(req, { year, month }) {
  const organizationId = req.organization.id;
  const { end } = monthDates(year, month);
  if (end >= localDateTime(zoneOf(req.user)).date) throw ApiError.conflict('A month can only be closed after it has ended');
  if (await AttendancePeriod.findOne({ where: { organizationId, year, month } })) throw ApiError.conflict('This month is already closed');
  const pending = await AttendanceRegularization.count({ where: { organizationId, status: 'pending', workDate: { [Op.between]: [`${year}-${String(month).padStart(2, '0')}-01`, end] } } });
  if (pending) throw new ApiError(409, `${pending} correction request${pending > 1 ? 's are' : ' is'} still waiting. Decide them before closing.`, { code: 'pending_requests', pending });

  const key = `${year}-${String(month).padStart(2, '0')}`;
  const summary = await payrollSummary(organizationId, key);
  const period = await AttendancePeriod.create({ organizationId, year, month, closedAt: new Date(), closedById: req.user.id, summary: summary.totals });
  await logWorkspaceAction({ organizationId, actorId: req.user.id, action: 'attendance.period_closed', targetType: 'attendance_period', targetId: period.id, meta: { month: key, ...summary.totals } });
  return { year, month, closed: true, closedAt: period.closedAt, summary: summary.totals };
}

export async function reopenPeriod(req, { year, month }) {
  const organizationId = req.organization.id;
  const period = await AttendancePeriod.findOne({ where: { organizationId, year, month } });
  if (!period) throw ApiError.notFound('This month is not closed');
  await period.destroy();
  await logWorkspaceAction({ organizationId, actorId: req.user.id, action: 'attendance.period_reopened', targetType: 'attendance_period', targetId: period.id, meta: { month: `${year}-${String(month).padStart(2, '0')}` } });
  return { year, month, closed: false };
}
