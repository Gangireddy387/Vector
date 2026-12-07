import { format, parseISO } from 'date-fns'
import { describe, expect, it } from 'vitest'
import { type EntryDraft, MAX_ENTRIES, blankDraft } from './timesheet-format'
import {
  DAY_FROM,
  DAY_SPAN,
  type DayInfo,
  barGeometry,
  copyDraftToNextWorkingDay,
  dayState,
  dayTimeline,
  draftsByDay,
  fillFromAttendance,
  filledWorkingDays,
  localTime,
  newEntryDraft,
  nextWorkingDay,
  overlappingDraftKeys,
  projectColor,
  projectHue,
  reviewDays,
  weekState,
} from './timesheet-grid'

const entry = (overrides: Partial<EntryDraft>): EntryDraft => ({ ...blankDraft(0), project: 'Website', ...overrides })

/** An ISO timestamp that reads as `HH:mm` in the viewer's local time, whatever that is. */
const at = (time: string) => parseISO(`2026-12-07T${time}:00`).toISOString()

const day = (index: number, overrides: Partial<DayInfo> = {}): DayInfo => ({
  date: format(new Date(2026, 11, 7 + index), 'yyyy-MM-dd'),
  day: index,
  kind: index < 5 ? 'working' : 'weekly_off',
  holiday: null,
  future: false,
  expectedMinutes: index < 5 ? 480 : 0,
  checkInAt: null,
  checkOutAt: null,
  ...overrides,
})
const week = (overrides: Record<number, Partial<DayInfo>> = {}) => Array.from({ length: 7 }, (_, index) => day(index, overrides[index]))

describe('projectColor', () => {
  it('gives a project the same colour every time, ignoring case and spaces', () => {
    expect(projectColor('Website')).toBe(projectColor('  website '))
    expect(projectColor('Website')).toMatch(/^oklch\(0\.66 0\.15 \d+\)$/)
  })

  it('hashes the name into one of twelve hues', () => {
    // 7 * 31 + 97 = 314; 314 % 12 = 2.
    expect(projectHue('a')).toBe(60)
    expect(projectColor('a')).toBe('oklch(0.66 0.15 60)')
    for (const name of ['Alpha', 'Beta', 'Gamma', 'Internal tools', 'Ünïcode']) {
      const hue = projectHue(name)!
      expect(hue % 30).toBe(0)
      expect(hue).toBeLessThan(360)
    }
  })

  it('has a neutral colour for no name', () => {
    expect(projectHue('  ')).toBeNull()
    expect(projectColor('')).toBe('var(--border)')
  })
})

describe('barGeometry', () => {
  it('places a block on the 06:00–22:00 strip', () => {
    // 10:00–14:00 is 4h after 06:00, lasting 4h out of 16h.
    expect(barGeometry(10 * 60, 4 * 60)).toEqual({ left: 25, width: 25 })
    expect(barGeometry(DAY_FROM, DAY_SPAN)).toEqual({ left: 0, width: 100 })
  })

  it('clamps what starts before or runs past the strip', () => {
    expect(barGeometry(5 * 60, 2 * 60)).toEqual({ left: 0, width: 100 / 16 })
    const late = barGeometry(21 * 60, 3 * 60)
    expect(late.left).toBeCloseTo(93.75)
    expect(late.left + late.width).toBeCloseTo(100)
  })

  it('keeps tiny and out-of-range blocks visible inside the strip', () => {
    expect(barGeometry(9 * 60, 1).width).toBe(0.8)
    const night = barGeometry(23 * 60, 60)
    expect(night.width).toBe(0.8)
    expect(night.left + night.width).toBeLessThanOrEqual(100)
    const early = barGeometry(2 * 60, 60)
    expect(early).toEqual({ left: 0, width: 0.8 })
  })
})

describe('dayTimeline', () => {
  it('draws timed entries in their project colour and skips the rest', () => {
    const timeline = dayTimeline([
      entry({ start: '09:00', end: '12:00' }),
      entry({ project: 'Docs', duration: '2' }),
      entry({ start: '13:00' }),
      entry({ start: '09:00', end: '09:00' }),
    ])
    expect(timeline.segments).toHaveLength(1)
    expect(timeline.segments[0]).toMatchObject({ color: projectColor('Website'), label: 'Website · 09:00–12:00', left: 18.75, width: 18.75 })
    expect(timeline.punch).toBeNull()
  })

  it('draws the punched window as a track', () => {
    const timeline = dayTimeline([], { checkInAt: at('09:00'), checkOutAt: at('18:00') })
    expect(timeline.segments).toEqual([])
    expect(timeline.punch).toEqual({ left: 18.75, width: 56.25 })
    expect(dayTimeline([], { checkInAt: at('09:00'), checkOutAt: null }).punch).toBeNull()
  })

  it('labels an entry without a project', () => {
    expect(dayTimeline([entry({ project: '', start: '09:00', end: '10:00' })]).segments[0]!.label).toBe('Activity · 09:00–10:00')
  })
})

describe('overlappingDraftKeys', () => {
  it('finds timed entries that overlap on the same day', () => {
    const a = entry({ start: '09:00', end: '12:00' })
    const b = entry({ start: '11:00', end: '13:00' })
    const apart = entry({ start: '13:00', end: '14:00' })
    const other = entry({ day: 1, start: '11:00', end: '13:00' })
    expect([...overlappingDraftKeys([a, b, apart, other])].sort()).toEqual([a.key, b.key].sort())
  })

  it('allows back-to-back and untimed entries, and sees overnight ones', () => {
    expect(overlappingDraftKeys([entry({ start: '09:00', end: '12:00' }), entry({ start: '12:00', end: '13:00' }), entry({ duration: '2' })]).size).toBe(0)
    expect(overlappingDraftKeys([entry({ start: '22:00', end: '23:30' }), entry({ start: '23:00', end: '02:00' })]).size).toBe(2)
  })
})

describe('dayState', () => {
  const working = { kind: 'working', future: false, expectedMinutes: 480 } as const

  it('is green once the expected hours are reached', () => {
    expect(dayState(480, working)).toEqual({ tone: 'success', fill: 100 })
    expect(dayState(600, working).tone).toBe('success')
  })

  it('is amber for a past working day with some time but not enough', () => {
    expect(dayState(240, working)).toEqual({ tone: 'warning', fill: 50 })
  })

  it('is neutral with no time, on future days, and on days with nothing expected', () => {
    expect(dayState(0, working)).toEqual({ tone: 'neutral', fill: 0 })
    expect(dayState(240, { ...working, future: true }).tone).toBe('neutral')
    expect(dayState(240, { kind: 'weekly_off', future: false, expectedMinutes: 0 })).toEqual({ tone: 'neutral', fill: 100 })
  })

  it('is red above 24 hours', () => {
    expect(dayState(1441, working).tone).toBe('danger')
    expect(dayState(1440, working).tone).toBe('success')
  })
})

describe('weekState', () => {
  it('colours the week total', () => {
    expect(weekState(2400, 2400, false)).toBe('success')
    expect(weekState(1200, 2400, true)).toBe('warning')
    expect(weekState(1200, 2400, false)).toBe('neutral')
    expect(weekState(0, 2400, true)).toBe('neutral')
    expect(weekState(60, 0, true)).toBe('neutral')
  })
})

describe('filledWorkingDays', () => {
  it('counts working days that have time', () => {
    const days = week()
    expect(filledWorkingDays(days, [480, 0, 60, 0, 0, 120, 0])).toEqual({ filled: 2, total: 5 })
  })
})

describe('newEntryDraft', () => {
  it('starts at 09:00 on an empty day', () => {
    expect(newEntryDraft([], day(0))).toMatchObject({ day: 0, start: '09:00', end: '', project: '', projectId: null })
  })

  it('starts at check-in when the day has punches', () => {
    expect(newEntryDraft([], day(0, { checkInAt: at('08:30') })).start).toBe('08:30')
  })

  it('carries on from the previous entry of the day', () => {
    const previous = entry({ projectId: 'p1', project: 'Website', activity: 'QA', start: '09:00', end: '11:15', custom: false })
    const next = newEntryDraft([previous], day(0, { checkInAt: at('08:30') }))
    expect(next).toMatchObject({ day: 0, start: '11:15', end: '', projectId: 'p1', project: 'Website', activity: 'QA', custom: false })
    expect(next.key).not.toBe(previous.key)
  })

  it('falls back to check-in when the previous entry has no end, and borrows the project from an earlier day', () => {
    const untimed = entry({ day: 0, duration: '2', activity: 'Docs' })
    expect(newEntryDraft([untimed], day(1, { checkInAt: at('10:00') }))).toMatchObject({ start: '10:00', project: 'Website', activity: 'Docs' })
    expect(newEntryDraft([untimed, entry({ day: 1, project: 'Other' })], day(2)).project).toBe('Other')
  })
})

describe('nextWorkingDay', () => {
  it('finds the next working day that can take time', () => {
    expect(nextWorkingDay(week(), 0)).toBe(1)
    expect(nextWorkingDay(week(), 4)).toBeNull()
    expect(nextWorkingDay(week({ 1: { kind: 'holiday' }, 2: { future: true } }), 0)).toBe(3)
    expect(nextWorkingDay(week({ 1: { kind: 'not_employed' } }), 0)).toBe(2)
  })
})

describe('copyDraftToNextWorkingDay', () => {
  it('puts a copy after the entries of the next working day', () => {
    const monday = entry({ day: 0, start: '09:00', end: '10:00', note: 'x' })
    const tuesday = entry({ day: 1, start: '09:00', end: '12:00' })
    const result = copyDraftToNextWorkingDay([monday, tuesday], monday.key, week())
    if ('error' in result) throw new Error(result.error)
    expect(result.day).toBe(1)
    expect(result.drafts).toHaveLength(3)
    expect(result.drafts.map((draft) => draft.day)).toEqual([0, 1, 1])
    const copy = result.drafts[2]!
    expect(copy).toMatchObject({ project: 'Website', start: '09:00', end: '10:00', note: 'x' })
    expect(copy.key).not.toBe(monday.key)
  })

  it('skips off days', () => {
    const friday = entry({ day: 3, duration: '1' })
    const days = week({ 4: { kind: 'holiday' } })
    expect(copyDraftToNextWorkingDay([friday], friday.key, days)).toEqual({ error: 'no-working-day' })
  })

  it('says why it cannot copy', () => {
    const last = entry({ day: 4, duration: '1' })
    expect(copyDraftToNextWorkingDay([last], last.key, week())).toEqual({ error: 'no-working-day' })
    expect(copyDraftToNextWorkingDay([last], 'missing', week())).toEqual({ error: 'no-working-day' })
    const first = entry({ day: 0, duration: '1' })
    const full = Array.from({ length: MAX_ENTRIES }, () => entry({ day: 0, duration: '1' }))
    expect(copyDraftToNextWorkingDay(full, first.key, week())).toEqual({ error: 'no-working-day' })
    expect(copyDraftToNextWorkingDay([first, ...full], first.key, week())).toEqual({ error: 'too-many' })
  })
})

describe('fillFromAttendance', () => {
  const punched = { checkInAt: at('09:00'), checkOutAt: at('17:30') }

  it('fills punched working days that have nothing yet, with the punch times', () => {
    const { added, needsProject } = fillFromAttendance([], week({ 0: punched, 1: punched }))
    expect(added.map((draft) => [draft.day, draft.start, draft.end])).toEqual([
      [0, '09:00', '17:30'],
      [1, '09:00', '17:30'],
    ])
    expect(added[0]).toMatchObject({ project: '', projectId: null })
    expect(needsProject).toBe(true)
  })

  it('uses the most recently used project and activity', () => {
    const earlier = entry({ day: 0, projectId: 'p1', project: 'Website', activity: 'QA', duration: '1', custom: false })
    const later = entry({ day: 1, projectId: 'p2', project: 'Mobile', activity: 'Build', duration: '1', custom: false })
    const { added, needsProject } = fillFromAttendance([earlier, later], week({ 2: punched }))
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ day: 2, projectId: 'p2', project: 'Mobile', activity: 'Build', custom: false })
    expect(needsProject).toBe(false)
  })

  it('falls back to last week’s entries', () => {
    const previous = [{ day: 0, projectId: null, project: 'Training', activity: 'Course', start: null, end: null, minutes: 60, note: null }]
    expect(fillFromAttendance([], week({ 0: punched }), previous).added[0]).toMatchObject({ project: 'Training', activity: 'Course', custom: true })
  })

  it('skips days that already have entries, future days, off days and days without both punches', () => {
    const existing = entry({ day: 0, project: 'Website', duration: '1' })
    const days = week({
      0: punched,
      1: { ...punched, future: true },
      2: { checkInAt: at('09:00'), checkOutAt: null },
      3: { checkInAt: at('09:00'), checkOutAt: at('09:00') },
      5: punched,
    })
    expect(fillFromAttendance([existing], days).added).toEqual([])
  })

  it('counts blank rows as nothing', () => {
    expect(fillFromAttendance([blankDraft(0)], week({ 0: punched })).added).toHaveLength(1)
  })
})

describe('localTime', () => {
  it('reads a timestamp in local time', () => {
    expect(localTime(at('07:05'))).toBe('07:05')
  })
})

describe('reviewDays', () => {
  it('uses the days the server sent', () => {
    const days = Array.from({ length: 7 }, (_, index) => day(index))
    expect(reviewDays({ weekStart: '2026-12-07', days })).toBe(days)
  })

  it('falls back to seven plain working days when the server sent none', () => {
    const days = reviewDays({ weekStart: '2026-12-07' })
    expect(days.map((item) => item.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(days.every((item) => item.kind === 'working' && !item.future && item.expectedMinutes === 0)).toBe(true)
  })
})

describe('draftsByDay', () => {
  it('groups saved entries by weekday as drafts', () => {
    const base = { projectId: null, activity: null, start: null, end: null, note: null }
    const groups = draftsByDay([
      { ...base, day: 2, project: 'B', minutes: 60 },
      { ...base, day: 0, project: 'A', minutes: 30 },
      { ...base, day: 2, project: 'C', minutes: 90 },
    ])
    expect(groups).toHaveLength(7)
    expect(groups[0]!.map((draft) => draft.project)).toEqual(['A'])
    expect(groups[2]!.map((draft) => draft.project)).toEqual(['B', 'C'])
    expect(groups[1]).toEqual([])
    expect(groups[0]![0]!.duration).toBe('0:30')
  })
})