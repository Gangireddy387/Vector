/*
 * Attendance and timesheet rules (no database).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_HR_SETTINGS,
  deriveDayStatus,
  evaluateDay,
  leaveWorkingDates,
  monthDates,
  resolveHrSettings,
  summarizeDays,
} from '../src/modules/attendance/attendance-rules.js';
import {
  minutesFromTimes,
  mondayOf,
  normalizeEntries,
  timesheetDueDate,
  timesheetGaps,
} from '../src/modules/timesheets/timesheet-rules.js';

const settings = { ...DEFAULT_HR_SETTINGS };
const at = (iso) => new Date(iso);

describe('evaluateDay', () => {
  it('counts a full, half and short day from worked minutes', () => {
    const base = { workDate: '2026-12-07', settings, timeZone: 'UTC' };
    assert.equal(evaluateDay({ ...base, checkInAt: at('2026-12-07T09:00:00Z'), checkOutAt: at('2026-12-07T18:00:00Z') }).status, 'present');
    assert.equal(evaluateDay({ ...base, checkInAt: at('2026-12-07T09:00:00Z'), checkOutAt: at('2026-12-07T13:00:00Z') }).status, 'half_day');
    assert.equal(evaluateDay({ ...base, checkInAt: at('2026-12-07T09:00:00Z'), checkOutAt: at('2026-12-07T11:00:00Z') }).status, 'absent');
  });

  it('is late only past the grace period, measured in the person’s own time zone', () => {
    const base = { workDate: '2026-12-07', settings, timeZone: 'Asia/Kolkata', checkOutAt: at('2026-12-07T13:00:00Z') };
    // 09:10 IST is inside the 15 minute grace; 09:20 IST is 20 minutes late.
    assert.equal(evaluateDay({ ...base, checkInAt: at('2026-12-07T03:40:00Z') }).lateMinutes, 0);
    assert.equal(evaluateDay({ ...base, checkInAt: at('2026-12-07T03:50:00Z') }).lateMinutes, 20);
  });

  it('never marks a rest day late', () => {
    const out = evaluateDay({ workDate: '2026-12-06', settings, timeZone: 'UTC', checkInAt: at('2026-12-06T12:00:00Z'), checkOutAt: at('2026-12-06T20:00:00Z') });
    assert.equal(out.lateMinutes, 0);
  });

  it('counts overtime only when enabled, after the threshold', () => {
    const base = { workDate: '2026-12-07', timeZone: 'UTC', checkInAt: at('2026-12-07T09:00:00Z'), checkOutAt: at('2026-12-07T20:00:00Z') };
    assert.equal(evaluateDay({ ...base, settings }).overtimeMinutes, 0);
    assert.equal(evaluateDay({ ...base, settings: { ...settings, overtimeEnabled: true } }).overtimeMinutes, 120);
  });
});

describe('deriveDayStatus', () => {
  const base = { today: '2026-12-10', settings, holiday: null, record: null, employedFrom: '2026-01-01' };

  it('orders: not employed, stored status, open punch, holiday, weekly off, upcoming, absent', () => {
    assert.equal(deriveDayStatus({ ...base, date: '2025-12-31' }), 'not_employed');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-07', record: { status: 'leave' } }), 'leave');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-10', record: { checkInAt: new Date() } }), 'in_progress');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-08', record: { checkInAt: new Date() } }), 'missed_punch');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-08', holiday: { isOptional: false } }), 'holiday');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-08', holiday: { isOptional: true } }), 'absent');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-06' }), 'weekly_off');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-11' }), 'upcoming');
    assert.equal(deriveDayStatus({ ...base, date: '2026-12-09' }), 'absent');
  });
});

describe('summarizeDays', () => {
  it('turns absences, unpaid leave and half days into loss of pay', () => {
    const days = ['present', 'present', 'half_day', 'absent', 'unpaid_leave', 'holiday', 'weekly_off', 'not_employed'].map((status) => ({ status, record: null }));
    const summary = summarizeDays(days);
    assert.equal(summary.employedDays, 7);
    assert.equal(summary.lopDays, 2.5);
    assert.equal(summary.payableDays, 4.5);
  });

  it('lists every date of a month', () => {
    assert.equal(monthDates(2026, 2).dates.length, 28);
    assert.equal(monthDates(2028, 2).dates.length, 29);
    assert.equal(monthDates(2026, 12).end, '2026-12-31');
  });
});

describe('resolveHrSettings', () => {
  it('falls back to defaults and keeps stored values', () => {
    assert.equal(resolveHrSettings(null).fullDayMinutes, 480);
    assert.equal(resolveHrSettings({ fullDayMinutes: 420, shiftStart: null }).shiftStart, '09:00');
    assert.equal(resolveHrSettings({ fullDayMinutes: 420 }).fullDayMinutes, 420);
    assert.equal(resolveHrSettings(null).annualPaidLeaveDays, 18);
  });
});

describe('leaveWorkingDates', () => {
  it('skips weekly offs and mandatory holidays, and keeps optional holidays', () => {
    const holidays = new Map([
      ['2026-12-25', { isOptional: false }],
      ['2026-12-24', { isOptional: true }],
    ]);
    // 2026-12-24 Thursday through 2026-12-28 Monday: Fri holiday optional counts, weekend skipped, Christmas skipped.
    assert.deepEqual(leaveWorkingDates('2026-12-24', '2026-12-28', settings, holidays), ['2026-12-24', '2026-12-28']);
  });
});

describe('timesheet weeks', () => {
  it('finds the Monday and the due date', () => {
    assert.equal(mondayOf('2026-12-10'), '2026-12-07');
    assert.equal(mondayOf('2026-12-13'), '2026-12-07');
    assert.equal(mondayOf('2026-12-07'), '2026-12-07');
    assert.equal(timesheetDueDate('2026-12-07', 1), '2026-12-14');
    assert.equal(timesheetDueDate('2026-12-07', 5), '2026-12-18');
  });

  it('rolls an end time at or before the start over to the next day', () => {
    assert.equal(minutesFromTimes('09:00', '17:30'), 510);
    assert.equal(minutesFromTimes('22:00', '02:00'), 240);
  });
});

describe('normalizeEntries', () => {
  const entry = (extra) => ({ day: 0, project: 'Website', ...extra });

  it('works out minutes from From/To and totals the week', () => {
    const { entries, totalMinutes } = normalizeEntries([entry({ start: '09:00', end: '12:00' }), entry({ day: 1, minutes: 90 })]);
    assert.equal(entries[0].minutes, 180);
    assert.equal(totalMinutes, 270);
  });

  it('rejects overlaps, empty projects, missing time and more than 24 hours a day', () => {
    assert.throws(() => normalizeEntries([entry({ start: '09:00', end: '11:00' }), entry({ start: '10:00', end: '12:00' })]), /overlap/);
    assert.throws(() => normalizeEntries([entry({ project: '  ', minutes: 30 })]), /project/);
    assert.throws(() => normalizeEntries([entry({})]), /time worked/);
    assert.throws(() => normalizeEntries([entry({ minutes: 1000 }), entry({ minutes: 600 })]), /24 hours/);
    assert.throws(() => normalizeEntries([entry({ start: '09:00', minutes: 30 })]), /From and To/);
  });
});

describe('timesheetGaps', () => {
  const weeks = [
    { weekStart: '2026-11-23', workingDays: 5, status: null },
    { weekStart: '2026-11-30', workingDays: 5, status: 'submitted' },
    { weekStart: '2026-12-07', workingDays: 5, status: null },
  ];
  const required = { ...settings, timesheetsRequired: true };

  it('marks past-due weeks missed or pending, and ignores weeks not yet due', () => {
    const gaps = timesheetGaps({ weeks, settings: required, today: '2026-12-08' });
    assert.deepEqual(gaps.missed, ['2026-11-23']);
    assert.deepEqual(gaps.pending, ['2026-11-30']);
  });

  it('does nothing unless timesheets are required, and honours the start week', () => {
    assert.deepEqual(timesheetGaps({ weeks, settings, today: '2026-12-08' }), { missed: [], pending: [] });
    const from = { ...required, timesheetsFrom: '2026-11-30' };
    assert.deepEqual(timesheetGaps({ weeks, settings: from, today: '2026-12-08' }).missed, []);
  });
});
