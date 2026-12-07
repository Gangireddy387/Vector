import { describe, expect, it } from 'vitest'
import {
  type DayRule,
  type EntryDraft,
  addDaysToDate,
  blankDraft,
  canReviewSheet,
  countByStatus,
  draftFromEntry,
  draftMinutes,
  draftsForOpenDays,
  draftsToInputs,
  formatDecimalHours,
  formatDurationInput,
  formatHoursMinutes,
  filterBoardRows,
  formatWeekRange,
  hoursNotes,
  isBlankDraft,
  isMonday,
  isValidReviewNote,
  matchesPerson,
  mergeDrafts,
  minutesBetweenTimes,
  missedActionNote,
  mondayOf,
  parseDurationInput,
  resolveWeek,
  snapshotDrafts,
  submittedShare,
  summarizeSettled,
  validateDrafts,
  waitingInfo,
  weekDates,
} from './timesheet-format'

const workingWeek = (): DayRule[] => Array.from({ length: 7 }, () => ({ kind: 'working', future: false }))

const draft = (overrides: Partial<EntryDraft>): EntryDraft => ({ ...blankDraft(0), project: 'Website', ...overrides })

describe('parseDurationInput', () => {
  it.each([
    ['1:30', 90],
    ['0:45', 45],
    ['1.5', 90],
    ['1,5', 90],
    ['2', 120],
    ['90m', 90],
    ['2h', 120],
    ['1h 30m', 90],
    ['1h30', null],
    ['45 min', 45],
    ['  3 hours ', 180],
  ])('reads %s', (text, minutes) => {
    expect(parseDurationInput(text)).toBe(minutes)
  })

  it('gives null for empty or unreadable text', () => {
    expect(parseDurationInput('')).toBeNull()
    expect(parseDurationInput('abc')).toBeNull()
    expect(parseDurationInput('1:75')).toBeNull()
    expect(parseDurationInput('h')).toBeNull()
  })
})

describe('formatting', () => {
  it('formats durations for inputs and summaries', () => {
    expect(formatDurationInput(90)).toBe('1:30')
    expect(formatDurationInput(5)).toBe('0:05')
    expect(formatHoursMinutes(450)).toBe('7h 30m')
    expect(formatHoursMinutes(120)).toBe('2h')
    expect(formatHoursMinutes(0)).toBe('0h')
    expect(formatDecimalHours(450)).toBe('7.5')
  })

  it('works out From–To, wrapping past midnight', () => {
    expect(minutesBetweenTimes('09:00', '17:30')).toBe(510)
    expect(minutesBetweenTimes('22:00', '02:00')).toBe(240)
  })
})

describe('week math', () => {
  it('finds the Monday of a week', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07')
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
    expect(mondayOf('2026-12-14')).toBe('2026-12-14')
    expect(isMonday('2026-12-07')).toBe(true)
    expect(isMonday('2026-12-08')).toBe(false)
  })

  it('moves by days across month and year ends', () => {
    expect(addDaysToDate('2026-12-28', 7)).toBe('2027-01-04')
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })

  it('formats the range of a week', () => {
    expect(formatWeekRange('2026-12-07')).toBe('7 Dec – 13 Dec 2026')
    expect(formatWeekRange('2026-12-28')).toBe('28 Dec 2026 – 3 Jan 2027')
  })

  it('reads ?week= safely', () => {
    expect(resolveWeek('2026-12-02', '2026-12-09')).toBe('2026-11-30')
    expect(resolveWeek('2027-02-01', '2026-12-09')).toBe('2026-12-07')
    expect(resolveWeek('nonsense', '2026-12-09')).toBe('2026-12-07')
    expect(resolveWeek(undefined, '2026-12-09')).toBe('2026-12-07')
  })
})

describe('drafts', () => {
  it('treats untouched rows as blank and ignores them', () => {
    expect(isBlankDraft(blankDraft(2))).toBe(true)
    expect(isBlankDraft(draft({}))).toBe(false)
    expect(draftsToInputs([blankDraft(0), draft({ duration: '1:30' })])).toEqual([
      { day: 0, projectId: null, project: 'Website', activity: null, start: null, end: null, minutes: 90, note: null },
    ])
  })

  it('sends From and To without minutes, and uses them over a duration', () => {
    const row = draft({ start: '09:00', end: '10:30', duration: '5' })
    expect(draftMinutes(row)).toBe(90)
    expect(draftsToInputs([row])[0]).toEqual({
      day: 0,
      projectId: null,
      project: 'Website',
      activity: null,
      start: '09:00',
      end: '10:30',
      note: null,
    })
  })

  it('restores a saved entry', () => {
    const timed = draftFromEntry({ day: 1, projectId: 'p1', project: 'Web', activity: 'QA', start: '09:00', end: '10:00', minutes: 60, note: null })
    expect(timed).toMatchObject({ day: 1, projectId: 'p1', custom: false, start: '09:00', end: '10:00', duration: '' })
    const duration = draftFromEntry({ day: 2, projectId: null, project: 'Training', activity: null, start: null, end: null, minutes: 90, note: 'x' })
    expect(duration).toMatchObject({ custom: true, duration: '1:30', note: 'x' })
  })

  it('notices changes through snapshots but not blank rows', () => {
    const row = draft({ duration: '1:30' })
    const before = snapshotDrafts([row], '')
    expect(snapshotDrafts([row, blankDraft(3)], '')).toBe(before)
    expect(snapshotDrafts([{ ...row, duration: '90m' }], '')).toBe(before)
    expect(snapshotDrafts([{ ...row, duration: '2' }], '')).not.toBe(before)
    expect(snapshotDrafts([row], 'hello')).not.toBe(before)
  })
})

describe('validateDrafts', () => {
  it('accepts a clean sheet and totals it', () => {
    const result = validateDrafts(
      [draft({ start: '09:00', end: '12:00' }), draft({ start: '13:00', end: '17:00' }), draft({ day: 1, duration: '1.5' })],
      workingWeek(),
    )
    expect(result.valid).toBe(true)
    expect(result.dayMinutes.slice(0, 2)).toEqual([420, 90])
    expect(result.totalMinutes).toBe(510)
  })

  it('skips blank rows', () => {
    const result = validateDrafts([blankDraft(0)], workingWeek())
    expect(result.valid).toBe(true)
    expect(result.entryCount).toBe(0)
  })

  it('asks for a project and for time', () => {
    const result = validateDrafts([draft({ project: '', duration: '1' }), draft({ duration: '' })], workingWeek())
    const [first, second] = Object.values(result.entries)
    expect(first?.[0]).toMatchObject({ message: 'Choose a project', kind: 'incomplete' })
    expect(second?.[0]?.message).toMatch(/Add time worked/)
    expect(result.valid).toBe(false)
  })

  it('needs From and To together', () => {
    const row = draft({ start: '09:00' })
    expect(validateDrafts([row], workingWeek()).entries[row.key]?.[0]?.message).toBe('Give both From and To, or enter a duration')
    const same = draft({ start: '09:00', end: '09:00' })
    expect(validateDrafts([same], workingWeek()).entries[same.key]?.[0]?.message).toBe('From and To cannot be the same')
  })

  it('rejects unreadable durations', () => {
    const row = draft({ duration: 'lots' })
    expect(validateDrafts([row], workingWeek()).entries[row.key]?.[0]?.message).toMatch(/Enter a duration/)
  })

  it('flags overlapping timed entries on the same day only', () => {
    const a = draft({ start: '09:00', end: '12:00' })
    const b = draft({ start: '11:00', end: '13:00' })
    const other = draft({ day: 1, start: '11:00', end: '13:00' })
    const result = validateDrafts([a, b, other], workingWeek())
    expect(result.entries[a.key]?.[0]?.message).toMatch(/Overlaps/)
    expect(result.entries[b.key]?.[0]?.message).toMatch(/Overlaps/)
    expect(result.entries[other.key]).toBeUndefined()
  })

  it('allows back-to-back entries and untimed entries beside timed ones', () => {
    const result = validateDrafts(
      [draft({ start: '09:00', end: '12:00' }), draft({ start: '12:00', end: '13:00' }), draft({ duration: '2' })],
      workingWeek(),
    )
    expect(result.valid).toBe(true)
  })

  it('catches an overnight entry overlapping the next timed one', () => {
    const night = draft({ start: '22:00', end: '23:30' })
    const late = draft({ start: '23:00', end: '02:00' })
    expect(validateDrafts([night, late], workingWeek()).valid).toBe(false)
  })

  it('rejects more than 24 hours in a day', () => {
    const result = validateDrafts([draft({ duration: '20' }), draft({ duration: '5' })], workingWeek())
    expect(result.days[0]?.[0]).toMatch(/more than 24 hours/)
    expect(result.valid).toBe(false)
    const single = draft({ duration: '25' })
    expect(validateDrafts([single], workingWeek()).entries[single.key]?.[0]?.message).toMatch(/24 hours/)
  })

  it('locks future days and days before joining', () => {
    const days = workingWeek()
    days[4] = { kind: 'working', future: true }
    days[1] = { kind: 'not_employed', future: false }
    const future = draft({ day: 4, duration: '1' })
    const early = draft({ day: 1, duration: '1' })
    const ok = draft({ day: 0, duration: '1' })
    const result = validateDrafts([future, early, ok], days)
    expect(result.entries[future.key]?.[0]).toMatchObject({ kind: 'conflict' })
    expect(result.entries[early.key]?.[0]?.message).toMatch(/before you joined/)
    expect(result.entries[ok.key]).toBeUndefined()
  })

  it('limits the number of entries', () => {
    const rows = Array.from({ length: 81 }, () => draft({ duration: '0:05' }))
    expect(validateDrafts(rows, workingWeek()).sheet[0]).toMatch(/at most 80/)
  })
})

describe('copying entries in', () => {
  it('only brings entries for days that can be edited', () => {
    const days = workingWeek()
    days[3] = { kind: 'working', future: true }
    const rows = draftsForOpenDays(
      [
        { day: 0, projectId: null, project: 'A', activity: null, start: null, end: null, minutes: 60, note: null },
        { day: 3, projectId: null, project: 'B', activity: null, start: null, end: null, minutes: 60, note: null },
      ],
      days,
    )
    expect(rows.map((row) => row.project)).toEqual(['A'])
  })

  it('merges without duplicating what is already there', () => {
    const existing = [draft({ projectId: 'p1', project: 'Web', duration: '1:30' })]
    const incoming = [
      draft({ projectId: 'p1', project: 'Web', duration: '90m' }),
      draft({ projectId: 'p2', project: 'Docs', duration: '2' }),
    ]
    const merged = mergeDrafts(existing, incoming)
    expect(merged.map((row) => row.project)).toEqual(['Web', 'Docs'])
  })
})

describe('reviewing helpers', () => {
  const now = new Date('2026-12-10T12:00:00Z').getTime()
  const ago = (days: number, extraHours = 0) => new Date(now - (days * 24 + extraHours) * 3_600_000).toISOString()

  it('knows who can review a sheet: submitted and not their own', () => {
    expect(canReviewSheet({ status: 'submitted', userId: 'a' }, 'me')).toBe(true)
    expect(canReviewSheet({ status: 'submitted', userId: 'me' }, 'me')).toBe(false)
    expect(canReviewSheet({ status: 'approved', userId: 'a' }, 'me')).toBe(false)
    expect(canReviewSheet({ status: 'draft', userId: 'a' }, 'me')).toBe(false)
  })

  it('validates the send back reason', () => {
    expect(isValidReviewNote('')).toBe(false)
    expect(isValidReviewNote('  ab  ')).toBe(false)
    expect(isValidReviewNote(' abc ')).toBe(true)
  })

  it('says how long a sheet has waited and flags it after two days', () => {
    expect(waitingInfo(null, now)).toBeNull()
    expect(waitingInfo('nonsense', now)).toBeNull()
    expect(waitingInfo(ago(0, 3), now)).toEqual({ days: 0, overdue: false, label: 'Waiting 0 days' })
    expect(waitingInfo(ago(1, 2), now)).toEqual({ days: 1, overdue: false, label: 'Waiting 1 day' })
    expect(waitingInfo(ago(2, 23), now)).toMatchObject({ days: 2, overdue: false })
    expect(waitingInfo(ago(3), now)).toEqual({ days: 3, overdue: true, label: 'Waiting 3 days' })
    expect(waitingInfo(ago(9), now)?.overdue).toBe(true)
  })

  it('searches people by name, ignoring case and surrounding spaces', () => {
    expect(matchesPerson('Asha Rao', '')).toBe(true)
    expect(matchesPerson('Asha Rao', '  ASHA ')).toBe(true)
    expect(matchesPerson('Asha Rao', 'rao')).toBe(true)
    expect(matchesPerson('Asha Rao', 'bob')).toBe(false)
    expect(matchesPerson(null, 'a')).toBe(false)
  })

  it('counts and filters board rows', () => {
    const rows = [
      { status: 'submitted' as const, user: { name: 'Asha' } },
      { status: 'missing' as const, user: { name: 'Bob' } },
      { status: 'submitted' as const, user: { name: 'Cara' } },
    ]
    expect(countByStatus(rows)).toEqual({ missing: 1, draft: 0, submitted: 2, approved: 0, rejected: 0 })
    expect(filterBoardRows(rows, null, '')).toHaveLength(3)
    expect(filterBoardRows(rows, 'submitted', '').map((row) => row.user.name)).toEqual(['Asha', 'Cara'])
    expect(filterBoardRows(rows, 'submitted', 'car').map((row) => row.user.name)).toEqual(['Cara'])
    expect(filterBoardRows(rows, 'approved', '')).toEqual([])
  })

  it('works out the share of people who have submitted', () => {
    expect(submittedShare({})).toEqual({ submitted: 0, total: 0, percent: 0 })
    expect(submittedShare({ missing: 1, draft: 1, submitted: 1, approved: 1, rejected: 0 })).toEqual({ submitted: 2, total: 4, percent: 50 })
    expect(submittedShare({ missing: 2, submitted: 1 }).percent).toBe(33)
  })

  it('describes what a missed timesheet costs', () => {
    expect(missedActionNote('lop')).toContain('LOP')
    expect(missedActionNote('flag')).toContain('flagged')
    expect(missedActionNote(undefined)).toBe('')
  })

  it('hints when the hours are far from punched or expected, and stays quiet otherwise', () => {
    expect(hoursNotes({ total: 2400, punched: 2400, expected: 2400 })).toEqual([])
    expect(hoursNotes({ total: 2400, punched: 2300, expected: 2400 })).toEqual([])
    expect(hoursNotes({ total: 0, punched: 2400, expected: 2400 })).toEqual([])
    const less = hoursNotes({ total: 1200, punched: 2400, expected: 2400 })
    expect(less).toHaveLength(2)
    expect(less[0]).toContain('20h less than the 40h punched')
    expect(less[1]).toContain('20h below the 40h expected')
    expect(hoursNotes({ total: 3000, punched: 0, expected: 2400 })[0]).toContain('10h above')
    // A small gap is not worth a hint, even when it is a big share of a short week.
    expect(hoursNotes({ total: 120, punched: 60, expected: 0 })).toEqual([])
  })

  it('summarizes requests sent at once', () => {
    const results: Array<PromiseSettledResult<unknown>> = [
      { status: 'fulfilled', value: 1 },
      { status: 'rejected', reason: new Error('nope') },
      { status: 'fulfilled', value: 2 },
      { status: 'rejected', reason: new Error('later') },
    ]
    const summary = summarizeSettled(results)
    expect(summary.done).toBe(2)
    expect(summary.failedIndexes).toEqual([1, 3])
    expect((summary.firstReason as Error).message).toBe('nope')
    expect(summarizeSettled([{ status: 'fulfilled', value: 1 }])).toEqual({ done: 1, failedIndexes: [], firstReason: undefined })
  })
})