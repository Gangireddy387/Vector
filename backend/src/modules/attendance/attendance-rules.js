import { addDaysToDate, zonedTimeToUtc } from '../../shared/utils/timezone.js';

/** Used until an organization saves its own rules. */
export const DEFAULT_HR_SETTINGS = {
  shiftStart: '09:00',
  graceMinutes: 15,
  fullDayMinutes: 480,
  halfDayMinutes: 240,
  weeklyOffs: [0, 6],
  overtimeEnabled: false,
  overtimeAfterMinutes: 540,
  regularizationWindowDays: 45,
  annualPaidLeaveDays: 18,
  timesheetsRequired: false,
  timesheetsFrom: null,
  timesheetDueWeekday: 1,
  timesheetMissedAction: 'flag',
};

/** The stored settings row (or nothing) merged over the defaults, as plain values. */
export function resolveHrSettings(row) {
  const stored = row ? (typeof row.get === 'function' ? row.get({ plain: true }) : row) : {};
  const merged = { ...DEFAULT_HR_SETTINGS };
  for (const key of Object.keys(DEFAULT_HR_SETTINGS)) {
    if (stored[key] !== undefined && stored[key] !== null) merged[key] = stored[key];
  }
  merged.timesheetsFrom = stored.timesheetsFrom ?? null;
  return merged;
}

/** Day of week (0 = Sunday) for a YYYY-MM-DD date. */
export const weekdayOf = (dateOnly) => new Date(`${dateOnly}T12:00:00Z`).getUTCDay();

export const isWeeklyOff = (dateOnly, settings) => (settings.weeklyOffs ?? []).includes(weekdayOf(dateOnly));

export const minutesBetween = (from, to) => Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000));

/** Whole minutes late for a check-in, or 0 when within the grace period. */
export function lateMinutesFor({ checkInAt, workDate, settings, timeZone }) {
  const start = zonedTimeToUtc(workDate, settings.shiftStart, timeZone);
  const late = Math.floor((new Date(checkInAt).getTime() - start.getTime()) / 60000);
  return late > settings.graceMinutes ? late : 0;
}

/** Worked minutes (check-out minus check-in, breaks included) turned into the day's outcome. */
export function evaluateDay({ checkInAt, checkOutAt, workDate, settings, timeZone }) {
  const workedMinutes = minutesBetween(checkInAt, checkOutAt);
  let status = 'absent';
  if (workedMinutes >= settings.fullDayMinutes) status = 'present';
  else if (workedMinutes >= settings.halfDayMinutes) status = 'half_day';
  const restDay = isWeeklyOff(workDate, settings);
  const lateMinutes = restDay ? 0 : lateMinutesFor({ checkInAt, workDate, settings, timeZone });
  const overtimeMinutes =
    settings.overtimeEnabled && workedMinutes > settings.overtimeAfterMinutes ? workedMinutes - settings.overtimeAfterMinutes : 0;
  return { workedMinutes, lateMinutes, overtimeMinutes, status };
}

/**
 * What a day counts as for one person.
 * `record` is the stored row (or null), `holiday` the company holiday on that date (or null), `employedFrom` the first
 * day they belong to the organization.
 */
export function deriveDayStatus({ date, today, record, holiday, settings, employedFrom }) {
  if (employedFrom && date < employedFrom) return 'not_employed';
  if (record?.status) return record.status;
  if (record?.checkInAt && !record.checkOutAt) return date === today ? 'in_progress' : 'missed_punch';
  if (holiday && !holiday.isOptional) return 'holiday';
  if (isWeeklyOff(date, settings)) return 'weekly_off';
  return date >= today ? 'upcoming' : 'absent';
}

export const isValidMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Every date in a month, plus its first and last day. */
export function monthDates(year, month) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const dates = [];
  for (let date = start; Number(date.slice(5, 7)) === month; date = addDaysToDate(date, 1)) dates.push(date);
  return { start, end: dates.at(-1), dates };
}

export const parseMonth = (value) => ({ year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) });

/** Every calendar date from `start` through `end`, inclusive. */
export function eachDate(start, end) {
  const dates = [];
  for (let date = start; date <= end; date = addDaysToDate(date, 1)) dates.push(date);
  return dates;
}

/**
 * Working days inside a leave range. Weekly offs and mandatory company holidays are not counted;
 * optional holidays still are, matching how attendance treats those days.
 */
export function leaveWorkingDates(start, end, settings, holidays = new Map()) {
  return eachDate(start, end).filter((date) => {
    if (isWeeklyOff(date, settings)) return false;
    const holiday = holidays.get(date);
    return !(holiday && !holiday.isOptional);
  });
}

/** How many of `dates` fall in `year`. */
export const datesInYear = (dates, year) => dates.filter((date) => date.startsWith(`${year}-`)).length;

/** Day statuses that count as the person being at work (a missed punch is given the benefit of the doubt). */
export const WORKED_STATUSES = ['present', 'missed_punch', 'in_progress'];

const EMPTY_COUNTS = () => ({
  present: 0,
  halfDay: 0,
  absent: 0,
  leave: 0,
  unpaidLeave: 0,
  holiday: 0,
  weeklyOff: 0,
  missedPunch: 0,
  late: 0,
  remote: 0,
  overtimeMinutes: 0,
  workedMinutes: 0,
});

/**
 * Totals for one person's month from their days (`[{ status, record }]`).
 * `lopDays` = absences + unpaid leave + half a day per half day; `payableDays` = employed days minus that.
 */
export function summarizeDays(days) {
  const counts = EMPTY_COUNTS();
  let employedDays = 0;
  for (const { status, record } of days) {
    if (status !== 'not_employed') employedDays += 1;
    if (status === 'present') counts.present += 1;
    else if (status === 'half_day') counts.halfDay += 1;
    else if (status === 'absent') counts.absent += 1;
    else if (status === 'leave') counts.leave += 1;
    else if (status === 'unpaid_leave') counts.unpaidLeave += 1;
    else if (status === 'holiday') counts.holiday += 1;
    else if (status === 'weekly_off') counts.weeklyOff += 1;
    else if (status === 'missed_punch') counts.missedPunch += 1;
    if (record) {
      if (record.lateMinutes > 0) counts.late += 1;
      if (record.workMode === 'remote') counts.remote += 1;
      counts.overtimeMinutes += record.overtimeMinutes ?? 0;
      counts.workedMinutes += record.workedMinutes ?? 0;
    }
  }
  const lopDays = counts.absent + counts.unpaidLeave + counts.halfDay * 0.5;
  return { ...counts, employedDays, lopDays, payableDays: Math.max(0, employedDays - lopDays) };
}
