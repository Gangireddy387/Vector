import { ApiError } from '../../shared/errors/api-error.js';
import { addDaysToDate } from '../../shared/utils/timezone.js';
import { weekdayOf } from '../attendance/attendance-rules.js';

export const MAX_ENTRIES = 80;
export const MAX_DAY_MINUTES = 1440;
/** How far back a week can still be edited. */
export const EDIT_WINDOW_WEEKS = 26;

/** The Monday on or before a date. */
export const mondayOf = (dateOnly) => addDaysToDate(dateOnly, -((weekdayOf(dateOnly) + 6) % 7));

export const isMonday = (dateOnly) => weekdayOf(dateOnly) === 1;

export const weekDates = (weekStart) => Array.from({ length: 7 }, (_, index) => addDaysToDate(weekStart, index));

/** The first `dueWeekday` (0 = Sunday) after the week ends. */
export function timesheetDueDate(weekStart, dueWeekday) {
  const sunday = addDaysToDate(weekStart, 6);
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = addDaysToDate(sunday, offset);
    if (weekdayOf(date) === dueWeekday) return date;
  }
  return addDaysToDate(sunday, 1);
}

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Minutes for a From–To pair; an end at or before the start means the next day. */
export const minutesFromTimes = (start, end) => {
  const from = toMinutes(start);
  const to = toMinutes(end);
  return to > from ? to - from : to + 1440 - from;
};

/**
 * Cleans a week's entries: trims text, works out minutes from From–To, and rejects bad rows,
 * overlapping timed entries on a day, and days over 24 hours. Returns the stored shape and the total.
 */
export function normalizeEntries(rawEntries) {
  if (rawEntries.length > MAX_ENTRIES) throw ApiError.badRequest(`A timesheet can have at most ${MAX_ENTRIES} entries`);
  const entries = rawEntries.map((raw, index) => {
    const label = `Entry ${index + 1}`;
    const project = raw.project.trim();
    if (!project) throw ApiError.badRequest(`${label}: choose a project`);
    const hasStart = Boolean(raw.start);
    const hasEnd = Boolean(raw.end);
    if (hasStart !== hasEnd) throw ApiError.badRequest(`${label}: give both From and To, or enter a duration`);
    let minutes = raw.minutes ?? 0;
    if (hasStart) {
      if (!isTime(raw.start) || !isTime(raw.end)) throw ApiError.badRequest(`${label}: use HH:mm for From and To`);
      if (raw.start === raw.end) throw ApiError.badRequest(`${label}: From and To cannot be the same`);
      minutes = minutesFromTimes(raw.start, raw.end);
    }
    if (!(minutes > 0)) throw ApiError.badRequest(`${label}: add time worked`);
    if (minutes > MAX_DAY_MINUTES) throw ApiError.badRequest(`${label}: cannot be more than 24 hours`);
    return {
      day: raw.day,
      projectId: raw.projectId ?? null,
      project,
      activity: raw.activity?.trim() || null,
      start: hasStart ? raw.start : null,
      end: hasEnd ? raw.end : null,
      minutes,
      note: raw.note?.trim() || null,
    };
  });

  for (let day = 0; day < 7; day += 1) {
    const forDay = entries.filter((entry) => entry.day === day);
    const total = forDay.reduce((sum, entry) => sum + entry.minutes, 0);
    if (total > MAX_DAY_MINUTES) throw ApiError.badRequest('A day cannot have more than 24 hours');
    const timed = forDay.filter((entry) => entry.start).map((entry) => ({ from: toMinutes(entry.start), to: toMinutes(entry.start) + entry.minutes }));
    timed.sort((a, b) => a.from - b.from);
    for (let i = 1; i < timed.length; i += 1) {
      if (timed[i].from < timed[i - 1].to) throw ApiError.badRequest('Timed entries on the same day overlap');
    }
  }
  return { entries, totalMinutes: entries.reduce((sum, entry) => sum + entry.minutes, 0) };
}

/** Rejects time on days that have not happened yet or that were before the person joined. */
export function assertEntriesAllowed(entries, weekStart, { today, employedFrom }) {
  for (const entry of entries) {
    const date = addDaysToDate(weekStart, entry.day);
    if (date > today) throw ApiError.badRequest(`You cannot log time on ${date}, it has not happened yet`);
    if (employedFrom && date < employedFrom) throw ApiError.badRequest(`${date} is before you joined the organization`);
  }
}

/** Calendar date of an entry. */
export const entryDate = (weekStart, entry) => addDaysToDate(weekStart, entry.day);

/**
 * Which weeks counted as missed or pending for payroll.
 * `weeks` is `[{ weekStart, workingDays, status }]` where status is the timesheet's status or null.
 * A week is "missed" once its due date has passed without an approved or submitted sheet, "pending" while submitted.
 * Nothing is missed unless the organization requires timesheets (from `timesheetsFrom`, if set).
 */
export function timesheetGaps({ weeks, settings, today }) {
  const missed = [];
  const pending = [];
  if (!settings.timesheetsRequired) return { missed, pending };
  for (const week of weeks) {
    if (settings.timesheetsFrom && week.weekStart < settings.timesheetsFrom) continue;
    if (!week.workingDays) continue;
    const due = timesheetDueDate(week.weekStart, settings.timesheetDueWeekday);
    if (due >= today) continue;
    if (week.status === 'approved') continue;
    if (week.status === 'submitted') pending.push(week.weekStart);
    else missed.push(week.weekStart);
  }
  return { missed, pending };
}
