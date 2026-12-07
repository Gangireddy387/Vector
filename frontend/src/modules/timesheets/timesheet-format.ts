import { addDays, format, getDay, isValid, parseISO, startOfWeek } from 'date-fns'
import { WAITING_HIGHLIGHT_DAYS, daysSince } from './timesheet-status'
import type { BoardStatus, MissedAction, Timesheet, TimesheetDayKind, TimesheetEntry, TimesheetEntryInput } from './timesheets.api'

/** Limits that mirror the server (`timesheet-rules.js` and `timesheet.validation.js`). */
export const MAX_DAY_MINUTES = 1440
export const MAX_ENTRIES = 80
export const MAX_PROJECT_LENGTH = 120
export const MAX_ACTIVITY_LENGTH = 120
export const MAX_ENTRY_NOTE_LENGTH = 300
export const MAX_SHEET_NOTE_LENGTH = 500

// ---------------------------------------------------------------- dates and weeks

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** `YYYY-MM-DD` for a local date. */
export const toDateString = (date: Date) => format(date, 'yyyy-MM-dd')

export const isDateString = (value: unknown): value is string =>
  typeof value === 'string' && DATE_PATTERN.test(value) && isValid(parseISO(value))

export const addDaysToDate = (date: string, days: number) => toDateString(addDays(parseISO(date), days))

/** The Monday on or before a date. */
export const mondayOf = (date: string) => toDateString(startOfWeek(parseISO(date), { weekStartsOn: 1 }))

export const isMonday = (date: string) => isDateString(date) && getDay(parseISO(date)) === 1

/** The seven dates of a week, Monday first. */
export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, index) => addDaysToDate(weekStart, index))

/**
 * Reads a `?week=` value: any valid date becomes its Monday, and a week that has not started yet becomes this week.
 * Anything unreadable gives this week.
 */
export function resolveWeek(value: unknown, today: string): string {
  const current = mondayOf(today)
  if (!isDateString(value)) return current
  const monday = mondayOf(value)
  return monday > current ? current : monday
}

/** "1 Dec – 7 Dec 2026"; both years are shown when the week crosses New Year. */
export function formatWeekRange(weekStart: string) {
  const start = parseISO(weekStart)
  const end = addDays(start, 6)
  if (start.getFullYear() !== end.getFullYear()) return `${format(start, 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`
  return `${format(start, 'd MMM')} – ${format(end, 'd MMM yyyy')}`
}

export const weekdayName = (date: string) => format(parseISO(date), 'EEEE')
export const shortDate = (date: string) => format(parseISO(date), 'd MMM')
export const longDate = (date: string) => format(parseISO(date), 'EEE, d MMM yyyy')

// ---------------------------------------------------------------- durations

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Reads what a person types for a duration: "1:30", "1.5" (hours), "2h", "1h 30m", "90m".
 * Gives minutes, or `null` when it cannot be understood.
 */
export function parseDurationInput(input: string): number | null {
  const text = input.trim().toLowerCase().replace(',', '.')
  if (!text) return null

  const clock = /^(\d{1,3}):([0-5]?\d)$/.exec(text)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])

  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number.parseFloat(text) * 60)

  const words = /^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes))?$/.exec(text)
  if (words && (words[1] || words[2])) {
    return Math.round((words[1] ? Number.parseFloat(words[1]) * 60 : 0) + (words[2] ? Number.parseInt(words[2], 10) : 0))
  }
  return null
}

/** How a duration is shown inside an input: 90 becomes "1:30". */
export const formatDurationInput = (minutes: number) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`

/** Hours as a decimal for summaries, e.g. 450 becomes "7.5". */
export const formatDecimalHours = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100)

/** "7h 30m", or "0h" for nothing (so a total never reads "0m"). */
export function formatHoursMinutes(minutes: number) {
  const rounded = Math.round(minutes)
  if (rounded <= 0) return '0h'
  const hours = Math.floor(rounded / 60)
  const rest = rounded % 60
  return [hours ? `${hours}h` : '', rest ? `${rest}m` : ''].filter(Boolean).join(' ')
}

/** Minutes since midnight for an `HH:mm` time. */
export const timeToMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const toMinutes = timeToMinutes

/** The message validation gives two timed entries of one day that overlap (the screen shows its own, per day). */
export const OVERLAP_ISSUE = 'Overlaps another timed entry on this day'

/** Minutes between From and To; an end at or before the start means the next day (same rule as the server). */
export function minutesBetweenTimes(start: string, end: string) {
  const from = toMinutes(start)
  const to = toMinutes(end)
  return to > from ? to - from : to + 1440 - from
}

// ---------------------------------------------------------------- drafts

/** One row being edited. Text fields are plain strings (empty = nothing) so they bind straight to inputs. */
export interface EntryDraft {
  key: string
  /** 0..6, Monday = 0. */
  day: number
  /** Set when a listed project was chosen. */
  projectId: string | null
  project: string
  /** The person types their own project name instead of choosing a listed one. */
  custom: boolean
  activity: string
  start: string
  end: string
  /** What was typed in the duration box (only used without From and To). */
  duration: string
  note: string
}

let keySeed = 0
export const newDraftKey = () => `entry-${(keySeed += 1)}`

export const blankDraft = (day: number): EntryDraft => ({
  key: newDraftKey(),
  day,
  projectId: null,
  project: '',
  custom: false,
  activity: '',
  start: '',
  end: '',
  duration: '',
  note: '',
})

export function draftFromEntry(entry: TimesheetEntry | TimesheetEntryInput): EntryDraft {
  const timed = Boolean(entry.start && entry.end)
  return {
    key: newDraftKey(),
    day: entry.day,
    projectId: entry.projectId ?? null,
    project: entry.project,
    custom: !entry.projectId,
    activity: entry.activity ?? '',
    start: entry.start ?? '',
    end: entry.end ?? '',
    duration: !timed && entry.minutes ? formatDurationInput(entry.minutes) : '',
    note: entry.note ?? '',
  }
}

/** A row nobody has filled in; these are left out when saving and when checking. */
export const isBlankDraft = (draft: EntryDraft) =>
  !draft.project.trim() && !draft.projectId && !draft.activity.trim() && !draft.start && !draft.end && !draft.duration.trim() && !draft.note.trim()

/** Minutes a row stands for: From–To when both are set, otherwise the typed duration. `null` when it cannot be worked out. */
export function draftMinutes(draft: EntryDraft): number | null {
  if (draft.start && draft.end) return draft.start === draft.end ? null : minutesBetweenTimes(draft.start, draft.end)
  if (draft.start || draft.end) return null
  return parseDurationInput(draft.duration)
}

/** The row in the shape the server expects. */
export function toEntryInput(draft: EntryDraft): TimesheetEntryInput {
  const timed = Boolean(draft.start && draft.end)
  return {
    day: draft.day,
    projectId: draft.projectId,
    project: draft.project.trim(),
    activity: draft.activity.trim() || null,
    start: timed ? draft.start : null,
    end: timed ? draft.end : null,
    ...(timed ? {} : { minutes: draftMinutes(draft) ?? 0 }),
    note: draft.note.trim() || null,
  }
}

/** The rows worth sending: blank rows are dropped. */
export const draftsToInputs = (drafts: EntryDraft[]) => drafts.filter((draft) => !isBlankDraft(draft)).map(toEntryInput)

/** A stable text form of the sheet, used to tell whether anything changed since it was loaded or saved. */
export function snapshotDrafts(drafts: EntryDraft[], note: string) {
  const rows = drafts
    .filter((draft) => !isBlankDraft(draft))
    .map((draft) => ({
      day: draft.day,
      projectId: draft.projectId,
      project: draft.project.trim(),
      activity: draft.activity.trim(),
      start: draft.start,
      end: draft.end,
      minutes: draft.start && draft.end ? null : (draftMinutes(draft) ?? draft.duration.trim()),
      note: draft.note.trim(),
    }))
  return JSON.stringify({ rows, note: note.trim() })
}

// ---------------------------------------------------------------- validation

/** What the checks need to know about a day. */
export interface DayRule {
  kind: TimesheetDayKind
  future: boolean
}

/** No time can be logged on a day that has not happened or was before the person joined. */
export const isDayLocked = (day: DayRule) => day.future || day.kind === 'not_employed'

export interface EntryIssue {
  message: string
  /** `incomplete`: still being filled in; `conflict`: the combination of rows or the day is not allowed. */
  kind: 'incomplete' | 'conflict'
}

export interface DraftValidation {
  /** Problems per row, by `EntryDraft.key`. */
  entries: Record<string, EntryIssue[]>
  /** Problems of a whole day (e.g. more than 24 hours), by day index. */
  days: Record<number, string[]>
  /** Problems of the whole sheet. */
  sheet: string[]
  /** Minutes per day, counting every row whose time can be worked out. */
  dayMinutes: number[]
  totalMinutes: number
  /** Rows that count (blank rows do not). */
  entryCount: number
  /** No problems at all: safe to send. */
  valid: boolean
}

/** Mirrors the server's checks so mistakes show up while typing. */
export function validateDrafts(drafts: EntryDraft[], days: DayRule[]): DraftValidation {
  const entries: Record<string, EntryIssue[]> = {}
  const dayIssues: Record<number, string[]> = {}
  const sheet: string[] = []
  const dayMinutes = Array.from({ length: 7 }, () => 0)

  const add = (draft: EntryDraft, issue: EntryIssue) => {
    const list = (entries[draft.key] ??= [])
    if (!list.some((existing) => existing.message === issue.message)) list.push(issue)
  }

  const filled = drafts.filter((draft) => !isBlankDraft(draft))
  if (filled.length > MAX_ENTRIES) sheet.push(`A timesheet can have at most ${MAX_ENTRIES} entries`)

  const resolved = new Map<string, number>()
  for (const draft of filled) {
    const rule = days[draft.day]
    if (rule && isDayLocked(rule)) {
      add(draft, {
        kind: 'conflict',
        message: rule.future ? 'You cannot log time on a day that has not happened yet' : 'This day is before you joined the organization',
      })
    }

    const project = draft.project.trim()
    if (!project) add(draft, { kind: 'incomplete', message: 'Choose a project' })
    else if (project.length > MAX_PROJECT_LENGTH) add(draft, { kind: 'incomplete', message: `Project name can be at most ${MAX_PROJECT_LENGTH} characters` })
    if (draft.activity.trim().length > MAX_ACTIVITY_LENGTH) add(draft, { kind: 'incomplete', message: `Activity can be at most ${MAX_ACTIVITY_LENGTH} characters` })
    if (draft.note.trim().length > MAX_ENTRY_NOTE_LENGTH) add(draft, { kind: 'incomplete', message: `Note can be at most ${MAX_ENTRY_NOTE_LENGTH} characters` })

    const hasStart = Boolean(draft.start)
    const hasEnd = Boolean(draft.end)
    if (hasStart !== hasEnd) {
      add(draft, { kind: 'incomplete', message: 'Give both From and To, or enter a duration' })
    } else if (hasStart && draft.start === draft.end) {
      add(draft, { kind: 'incomplete', message: 'From and To cannot be the same' })
    } else if (!hasStart) {
      const text = draft.duration.trim()
      const parsed = parseDurationInput(text)
      if (!text) add(draft, { kind: 'incomplete', message: 'Add time worked: From and To, or a duration' })
      else if (parsed === null) add(draft, { kind: 'incomplete', message: 'Enter a duration like 1:30, 1.5 or 90m' })
      else if (parsed <= 0) add(draft, { kind: 'incomplete', message: 'Add time worked' })
    }

    const minutes = draftMinutes(draft)
    if (minutes !== null && minutes > 0) {
      resolved.set(draft.key, minutes)
      if (minutes > MAX_DAY_MINUTES) add(draft, { kind: 'conflict', message: 'An entry cannot be more than 24 hours' })
      if (draft.day >= 0 && draft.day < 7) dayMinutes[draft.day]! += minutes
    }
  }

  for (let day = 0; day < 7; day += 1) {
    if (dayMinutes[day]! > MAX_DAY_MINUTES) {
      dayIssues[day] = [`A day cannot have more than 24 hours (this one has ${formatHoursMinutes(dayMinutes[day]!)})`]
    }
    const timed = filled
      .filter((draft) => draft.day === day && draft.start && draft.end && resolved.has(draft.key))
      .map((draft) => ({ draft, from: toMinutes(draft.start), to: toMinutes(draft.start) + resolved.get(draft.key)! }))
      .sort((a, b) => a.from - b.from)
    let widest: (typeof timed)[number] | null = null
    for (const current of timed) {
      if (widest && current.from < widest.to) {
        add(current.draft, { kind: 'conflict', message: OVERLAP_ISSUE })
        add(widest.draft, { kind: 'conflict', message: OVERLAP_ISSUE })
      }
      if (!widest || current.to > widest.to) widest = current
    }
  }

  const totalMinutes = dayMinutes.reduce((sum, value) => sum + value, 0)
  const valid = !sheet.length && !Object.keys(entries).length && !Object.keys(dayIssues).length
  return { entries, days: dayIssues, sheet, dayMinutes, totalMinutes, entryCount: filled.length, valid }
}

// ---------------------------------------------------------------- copying entries in

/** Drafts for the entries that fall on days people can log time on. */
export const draftsForOpenDays = (entries: Array<TimesheetEntry | TimesheetEntryInput>, days: DayRule[]) =>
  entries.filter((entry) => days[entry.day] && !isDayLocked(days[entry.day]!)).map(draftFromEntry)

const signature = (draft: EntryDraft) =>
  [draft.day, draft.projectId ?? draft.project.trim().toLowerCase(), draft.start, draft.end, draftMinutes(draft) ?? ''].join('|')

/** Adds `incoming` to `existing`, leaving out rows that are already there. */
export function mergeDrafts(existing: EntryDraft[], incoming: EntryDraft[]) {
  const seen = new Set(existing.filter((draft) => !isBlankDraft(draft)).map(signature))
  const added = incoming.filter((draft) => {
    const key = signature(draft)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return [...existing, ...added]
}

/** Puts rows in day order (and keeps their order within a day). */
export const sortDrafts = (drafts: EntryDraft[]) =>
  drafts
    .map((draft, index) => ({ draft, index }))
    .sort((a, b) => a.draft.day - b.draft.day || a.index - b.index)
    .map(({ draft }) => draft)

// ---------------------------------------------------------------- reviewing

/** What a reviewer has to write when sending a week back (mirrors the server). */
export const MIN_REVIEW_NOTE = 3
export const MAX_REVIEW_NOTE = 500
export const isValidReviewNote = (note: string) => note.trim().length >= MIN_REVIEW_NOTE

/** Submitted, and not the viewer's own: nobody reviews themselves. */
export const canReviewSheet = (sheet: Pick<Timesheet, 'status' | 'userId'>, viewerId: string | null | undefined) =>
  sheet.status === 'submitted' && sheet.userId !== viewerId

export interface WaitingInfo {
  /** Whole days since it was sent. */
  days: number
  /** Waiting longer than `WAITING_HIGHLIGHT_DAYS`: shown as a warning. */
  overdue: boolean
  /** "Waiting 3 days". */
  label: string
}

/** How long a submitted sheet has been waiting, or `null` when it has no (readable) submit time. */
export function waitingInfo(submittedAt: string | null | undefined, now = Date.now()): WaitingInfo | null {
  if (!submittedAt || Number.isNaN(new Date(submittedAt).getTime())) return null
  const days = daysSince(submittedAt, now)
  return { days, overdue: days > WAITING_HIGHLIGHT_DAYS, label: `Waiting ${days} ${days === 1 ? 'day' : 'days'}` }
}

/** Does a person's name match what was typed in a search box (case and spaces around it ignored; empty matches all)? */
export function matchesPerson(name: string | null | undefined, search: string) {
  const term = search.trim().toLowerCase()
  return !term || (name ?? '').toLowerCase().includes(term)
}

/** How many rows are in each status. */
export function countByStatus(rows: Array<{ status: BoardStatus }>): Record<BoardStatus, number> {
  const counts: Record<BoardStatus, number> = { missing: 0, draft: 0, submitted: 0, approved: 0, rejected: 0 }
  for (const row of rows) counts[row.status] += 1
  return counts
}

/** Board rows of one status (`null` = all) whose person matches the search. */
export function filterBoardRows<T extends { status: BoardStatus; user: { name: string } }>(rows: T[], status: BoardStatus | null, search: string): T[] {
  return rows.filter((row) => (!status || row.status === status) && matchesPerson(row.user.name, search))
}

/** Share of the week's people who have sent their sheet in (submitted or already approved). */
export function submittedShare(counts: Partial<Record<BoardStatus, number>>) {
  const total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0)
  const submitted = (counts.submitted ?? 0) + (counts.approved ?? 0)
  return { submitted, total, percent: total ? Math.round((submitted / total) * 100) : 0 }
}

/** What happens to a person who misses the deadline, as a sentence ("" when unknown). */
export function missedActionNote(action: MissedAction | null | undefined) {
  if (action === 'lop') return 'Missed timesheets count as unpaid days (LOP).'
  if (action === 'flag') return 'Missed timesheets are flagged on the payslip.'
  return ''
}

/**
 * Plain-language hints when the hours on a sheet are far from the punched or the expected hours (more than an hour
 * and more than 20% off). Informational only: the reviewer decides.
 */
export function hoursNotes(hours: { total: number; punched: number; expected: number }): string[] {
  const notes: string[] = []
  const far = (value: number, reference: number) => Math.abs(value - reference) > Math.max(60, reference * 0.2)
  const gap = (value: number, reference: number) => formatHoursMinutes(Math.abs(value - reference))
  if (hours.total > 0 && hours.punched > 0 && far(hours.total, hours.punched)) {
    notes.push(`Logged hours are ${gap(hours.total, hours.punched)} ${hours.total > hours.punched ? 'more' : 'less'} than the ${formatHoursMinutes(hours.punched)} punched in attendance.`)
  }
  if (hours.total > 0 && hours.expected > 0 && far(hours.total, hours.expected)) {
    notes.push(`The total is ${gap(hours.total, hours.expected)} ${hours.total > hours.expected ? 'above' : 'below'} the ${formatHoursMinutes(hours.expected)} expected for the week.`)
  }
  return notes
}

/** Results of several requests sent at once: how many worked, and which (by position) did not. */
export function summarizeSettled(results: Array<PromiseSettledResult<unknown>>) {
  const failedIndexes = results.flatMap((result, index) => (result.status === 'rejected' ? [index] : []))
  const first = failedIndexes.length ? (results[failedIndexes[0]!] as PromiseRejectedResult).reason : undefined
  return { done: results.length - failedIndexes.length, failedIndexes, firstReason: first as unknown }
}
