import { format, parseISO } from 'date-fns'
import {
  type EntryDraft,
  MAX_ENTRIES,
  blankDraft,
  draftMinutes,
  isBlankDraft,
  isDayLocked,
  minutesBetweenTimes,
  newDraftKey,
  draftFromEntry,
  sortDrafts,
  timeToMinutes,
  weekDates,
} from './timesheet-format'
import type { TimesheetEntry, TimesheetWeekDay } from './timesheets.api'

/**
 * Pure helpers behind the day-by-day timesheet grid: project colours, the per-day timeline, day and week colours,
 * and the "add", "copy" and "fill from attendance" actions. Kept out of the components so they can be tested.
 */

/** What a day section needs to know about a day (a `TimesheetWeekDay` has all of it). */
export type DayInfo = Pick<
  TimesheetWeekDay,
  'date' | 'day' | 'kind' | 'holiday' | 'future' | 'expectedMinutes' | 'checkInAt' | 'checkOutAt'
>

// ---------------------------------------------------------------- colours

/** A hue 0..330 for a project name (same name, same hue, case and spaces ignored); `null` for no name. */
export function projectHue(name: string): number | null {
  const key = name.trim().toLowerCase()
  if (!key) return null
  let hash = 7
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return (hash % 12) * 30
}

/** A steady colour per project name, readable in light and dark mode. */
export function projectColor(name: string): string {
  const hue = projectHue(name)
  return hue === null ? 'var(--border)' : `oklch(0.66 0.15 ${hue})`
}

// ---------------------------------------------------------------- the day strip

/** The strip runs from 06:00 to 22:00. */
export const DAY_FROM = 6 * 60
export const DAY_SPAN = 16 * 60
/** Even a very short entry stays visible. */
export const MIN_BAR_PERCENT = 0.8

export interface BarGeometry {
  /** Percent of the strip. */
  left: number
  width: number
}

/** Where a block starting at `from` (minutes since midnight) lasting `minutes` sits on the strip; clamped to 06:00–22:00. */
export function barGeometry(from: number, minutes: number): BarGeometry {
  const end = DAY_FROM + DAY_SPAN
  const clamp = (value: number) => Math.min(Math.max(value, DAY_FROM), end)
  const start = clamp(from)
  const stop = clamp(from + minutes)
  const left = Math.min(((start - DAY_FROM) / DAY_SPAN) * 100, 100 - MIN_BAR_PERCENT)
  const width = Math.min(100 - left, Math.max(MIN_BAR_PERCENT, ((stop - start) / DAY_SPAN) * 100))
  const round = (value: number) => Math.round(value * 1e4) / 1e4
  return { left: round(left), width: round(width) }
}

/** `HH:mm` in the viewer's local time, for a timestamp from the server. */
export const localTime = (iso: string) => format(parseISO(iso), 'HH:mm')

export interface TimelineSegment extends BarGeometry {
  key: string
  color: string
  label: string
}

export interface DayTimeline {
  segments: TimelineSegment[]
  /** The punched window (check-in to check-out), drawn as a faint track. */
  punch: BarGeometry | null
}

/** The timed entries of one day (and the punched window) as bars on the strip. */
export function dayTimeline(
  drafts: EntryDraft[],
  punches: { checkInAt: string | null; checkOutAt: string | null } | null = null,
): DayTimeline {
  const segments: TimelineSegment[] = []
  for (const draft of drafts) {
    if (!draft.start || !draft.end) continue
    const minutes = draftMinutes(draft)
    if (!minutes) continue
    segments.push({
      key: draft.key,
      color: projectColor(draft.project),
      label: `${draft.project.trim() || 'Activity'} · ${draft.start}–${draft.end}`,
      ...barGeometry(timeToMinutes(draft.start), minutes),
    })
  }
  let punch: BarGeometry | null = null
  if (punches?.checkInAt && punches.checkOutAt) {
    const from = localTime(punches.checkInAt)
    const to = localTime(punches.checkOutAt)
    if (from !== to) punch = barGeometry(timeToMinutes(from), minutesBetweenTimes(from, to))
  }
  return { segments, punch }
}

/** Keys of timed entries whose From–To overlaps another timed entry on the same day. */
export function overlappingDraftKeys(drafts: EntryDraft[]): Set<string> {
  const out = new Set<string>()
  const timed = drafts
    .filter((draft) => draft.start && draft.end)
    .map((draft) => ({ draft, minutes: draftMinutes(draft) }))
    .filter((item): item is { draft: EntryDraft; minutes: number } => Boolean(item.minutes))
  timed.forEach((a, index) => {
    for (const b of timed.slice(index + 1)) {
      if (a.draft.day !== b.draft.day) continue
      const from = timeToMinutes(a.draft.start)
      const other = timeToMinutes(b.draft.start)
      if (from < other + b.minutes && other < from + a.minutes) {
        out.add(a.draft.key)
        out.add(b.draft.key)
      }
    }
  })
  return out
}

// ---------------------------------------------------------------- day and week state

export type StateTone = 'success' | 'warning' | 'danger' | 'neutral'

export interface DayState {
  tone: StateTone
  /** How full the progress bar is, 0..100. */
  fill: number
}

/**
 * The colour of a day's total: green once the expected hours are reached, amber when a past working day has some time
 * but not enough, red above 24 hours, neutral otherwise.
 */
export function dayState(total: number, day: Pick<DayInfo, 'kind' | 'future' | 'expectedMinutes'>): DayState {
  const expected = day.expectedMinutes
  const fill = expected ? Math.min(100, Math.round((total / expected) * 100)) : total ? 100 : 0
  if (total > 1440) return { tone: 'danger', fill }
  if (expected && total >= expected) return { tone: 'success', fill }
  if (day.kind === 'working' && !day.future && expected && total) return { tone: 'warning', fill }
  return { tone: 'neutral', fill }
}

/** The colour of the week total: green when the expected hours are reached, amber when the week is over and short. */
export function weekState(total: number, expected: number, weekOver: boolean): StateTone {
  if (expected && total >= expected) return 'success'
  if (weekOver && total > 0 && expected) return 'warning'
  return 'neutral'
}

/** Working days that have some time, out of all working days of the week. */
export function filledWorkingDays(days: Pick<DayInfo, 'kind' | 'day'>[], dayMinutes: number[]) {
  const working = days.filter((day) => day.kind === 'working')
  return { filled: working.filter((day) => (dayMinutes[day.day] ?? 0) > 0).length, total: working.length }
}

/** "Mon 1 Dec"-style parts of a date, for the date tile. */
export function dayTile(date: string) {
  const parsed = parseISO(date)
  return { weekday: format(parsed, 'EEE'), day: format(parsed, 'd'), month: format(parsed, 'MMM'), long: format(parsed, 'EEEE') }
}

// ---------------------------------------------------------------- actions

/** A new entry for a day: starts where the previous one ended (else at check-in, else 09:00), same project and activity. */
export function newEntryDraft(drafts: EntryDraft[], day: DayInfo): EntryDraft {
  const sameDay = drafts.filter((draft) => draft.day === day.day)
  const previous = sameDay.at(-1)
  // First entry of the day: carry on with what was used on the nearest earlier day.
  const reference = previous ?? [...drafts].reverse().find((draft) => draft.day < day.day && draft.project.trim())
  const start = previous?.end || (day.checkInAt ? localTime(day.checkInAt) : '09:00')
  const entry = blankDraft(day.day)
  if (reference) {
    Object.assign(entry, {
      projectId: reference.projectId,
      project: reference.project,
      custom: reference.custom,
      activity: reference.activity,
    })
  }
  entry.start = start
  return entry
}

/** The first working day after `from` that can take time, or `null` when the week has none left. */
export function nextWorkingDay(days: Pick<DayInfo, 'kind' | 'future'>[], from: number): number | null {
  const index = days.findIndex((day, position) => position > from && day.kind === 'working' && !isDayLocked(day))
  return index === -1 ? null : index
}

export type CopyResult = { drafts: EntryDraft[]; day: number } | { error: 'no-working-day' | 'too-many' }

/** A copy of one entry placed after the entries of the next working day. */
export function copyDraftToNextWorkingDay(drafts: EntryDraft[], key: string, days: DayInfo[]): CopyResult {
  const source = drafts.find((draft) => draft.key === key)
  if (!source) return { error: 'no-working-day' }
  const day = nextWorkingDay(days, source.day)
  if (day === null) return { error: 'no-working-day' }
  if (drafts.filter((draft) => !isBlankDraft(draft)).length >= MAX_ENTRIES) return { error: 'too-many' }
  return { drafts: sortDrafts([...drafts, { ...source, key: newDraftKey(), day }]), day }
}

export interface AttendanceFill {
  added: EntryDraft[]
  /** The entries have no project because none was used yet. */
  needsProject: boolean
}

/**
 * One entry for each past (or today's) working day that has punched times and nothing entered yet, using the check-in
 * and check-out times, under the most recently used project and activity (or none).
 */
export function fillFromAttendance(drafts: EntryDraft[], days: DayInfo[], previousEntries: TimesheetEntry[] = []): AttendanceFill {
  const lastDraft = [...drafts].reverse().find((draft) => draft.project.trim())
  const lastPrevious = [...previousEntries].reverse().find((entry) => entry.project.trim())
  const recent = lastDraft ?? lastPrevious
  const filled = new Set(drafts.filter((draft) => !isBlankDraft(draft)).map((draft) => draft.day))

  const added: EntryDraft[] = []
  for (const day of days) {
    if (day.future || day.kind !== 'working' || filled.has(day.day) || !day.checkInAt || !day.checkOutAt) continue
    const start = localTime(day.checkInAt)
    const end = localTime(day.checkOutAt)
    if (start === end) continue
    const entry = blankDraft(day.day)
    if (recent) {
      Object.assign(entry, {
        projectId: recent.projectId,
        project: recent.project,
        custom: !recent.projectId,
        activity: recent.activity ?? '',
      })
    }
    entry.start = start
    entry.end = end
    added.push(entry)
  }
  return { added, needsProject: !recent && added.length > 0 }
}

// ---------------------------------------------------------------- reviewing

/**
 * The seven days of a sheet opened for review (Monday first). The server sends them with the sheet; when it does not,
 * every day reads as a plain working day with no expected hours.
 */
export function reviewDays(sheet: { weekStart: string; days?: DayInfo[] }): DayInfo[] {
  if (sheet.days?.length === 7) return sheet.days
  return weekDates(sheet.weekStart).map((date, day) => ({
    date,
    day,
    kind: 'working',
    holiday: null,
    future: false,
    expectedMinutes: 0,
    checkInAt: null,
    checkOutAt: null,
  }))
}

/** Saved entries as read-only drafts, grouped by day (index 0 = Monday). */
export function draftsByDay(entries: TimesheetEntry[]): EntryDraft[][] {
  const groups: EntryDraft[][] = Array.from({ length: 7 }, () => [])
  for (const draft of sortDrafts(entries.map(draftFromEntry))) groups[draft.day]?.push(draft)
  return groups
}