import { AxiosError, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import type { HrSettings } from './attendance.api'
import {
  addMinutesToTime,
  canEditDay,
  canRequestCorrection,
  changedSettings,
  defaultPayrollMonth,
  errorCode,
  formatMinutes,
  leadingBlanks,
  minutesToHours,
  monthKey,
  periodState,
  pickTab,
  roundToQuarter,
  shiftMonth,
  timeInZone,
  validateSettings,
  workProgress,
  zoneDiffers,
} from './utils'

const settings = (overrides: Partial<HrSettings> = {}): HrSettings => ({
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
  ...overrides,
})

describe('formatting', () => {
  it('writes minutes as hours and minutes', () => {
    expect(formatMinutes(0)).toBe('0 m')
    expect(formatMinutes(45)).toBe('45 m')
    expect(formatMinutes(120)).toBe('2 h')
    expect(formatMinutes(450)).toBe('7 h 30 m')
    expect(formatMinutes(null)).toBe('0 m')
  })

  it('writes minutes as decimal hours', () => {
    expect(minutesToHours(450)).toBe('7.5')
    expect(minutesToHours(480)).toBe('8')
    expect(minutesToHours(undefined)).toBe('0')
  })

  it('shows a timestamp in the requested zone', () => {
    expect(timeInZone('2026-03-02T03:30:00.000Z', 'Asia/Kolkata')).toBe('09:00')
    expect(timeInZone('2026-03-02T03:30:00.000Z', 'UTC')).toBe('03:30')
    expect(timeInZone(null, 'UTC')).toBe('-')
  })
})

describe('zoneDiffers', () => {
  it('is false for the same zone, a missing zone or a legacy alias', () => {
    expect(zoneDiffers('Asia/Kolkata', 'Asia/Kolkata')).toBe(false)
    expect(zoneDiffers('Asia/Calcutta', 'Asia/Kolkata')).toBe(false)
    expect(zoneDiffers(undefined, 'Asia/Kolkata')).toBe(false)
  })

  it('is true for another zone', () => {
    expect(zoneDiffers('Europe/London', 'Asia/Kolkata')).toBe(true)
  })
})

describe('months', () => {
  it('shifts across year boundaries', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(monthKey(2026, 3)).toBe('2026-03')
  })

  it('counts the blank cells before the 1st in a Monday-first grid', () => {
    expect(leadingBlanks(1)).toBe(0) // Monday
    expect(leadingBlanks(0)).toBe(6) // Sunday
    expect(leadingBlanks(3)).toBe(2) // Wednesday
  })
})

describe('workProgress', () => {
  it('reports percent and time left', () => {
    expect(workProgress(240, 480)).toEqual({ percent: 50, leftMinutes: 240, reached: false })
  })

  it('caps at a full day', () => {
    expect(workProgress(600, 480)).toEqual({ percent: 100, leftMinutes: 0, reached: true })
  })
})

describe('canRequestCorrection', () => {
  const base = { date: '2026-03-10', status: 'absent' as const, pendingRegularization: false }
  const options = { today: '2026-03-12', periodClosed: false, windowDays: 45 }

  it('allows a past day', () => expect(canRequestCorrection(base, options)).toBe(true))
  it('allows today', () => expect(canRequestCorrection({ ...base, date: '2026-03-12', status: 'in_progress' }, options)).toBe(true))
  it('blocks future, upcoming and not-yet-joined days', () => {
    expect(canRequestCorrection({ ...base, date: '2026-03-13', status: 'upcoming' }, options)).toBe(false)
    expect(canRequestCorrection({ ...base, status: 'not_employed' }, options)).toBe(false)
  })
  it('blocks closed months and days that already have a request', () => {
    expect(canRequestCorrection(base, { ...options, periodClosed: true })).toBe(false)
    expect(canRequestCorrection({ ...base, pendingRegularization: true }, options)).toBe(false)
  })
  it('blocks days older than the correction window', () => {
    expect(canRequestCorrection({ ...base, date: '2026-01-20' }, options)).toBe(false)
    expect(canRequestCorrection({ ...base, date: '2026-01-26' }, options)).toBe(true)
  })
})

describe('canEditDay', () => {
  it('allows today and the past, not the future or before joining', () => {
    expect(canEditDay({ date: '2026-03-12', status: 'absent' }, '2026-03-12')).toBe(true)
    expect(canEditDay({ date: '2026-03-13', status: 'upcoming' }, '2026-03-12')).toBe(false)
    expect(canEditDay({ date: '2026-03-01', status: 'not_employed' }, '2026-03-12')).toBe(false)
  })
})

describe('periods', () => {
  it('works out where a month stands', () => {
    expect(periodState({ closed: true, ended: true, pendingRegularizations: 3 })).toBe('closed')
    expect(periodState({ closed: false, ended: false, pendingRegularizations: 0 })).toBe('in_progress')
    expect(periodState({ closed: false, ended: true, pendingRegularizations: 2 })).toBe('blocked')
    expect(periodState({ closed: false, ended: true, pendingRegularizations: 0 })).toBe('ready')
  })

  it('opens on the latest finished month', () => {
    const periods = [
      { month: 1, ended: true },
      { month: 2, ended: true },
      { month: 3, ended: false },
    ]
    expect(defaultPayrollMonth(periods)).toBe(2)
    expect(defaultPayrollMonth([{ month: 1, ended: false }])).toBe(1)
  })
})

describe('time helpers', () => {
  it('rounds to quarter hours', () => {
    expect(roundToQuarter('09:07')).toBe('09:00')
    expect(roundToQuarter('09:08')).toBe('09:15')
    expect(roundToQuarter('23:59')).toBe('23:45')
  })

  it('adds minutes and wraps past midnight', () => {
    expect(addMinutesToTime('09:00', 480)).toBe('17:00')
    expect(addMinutesToTime('20:00', 480)).toBe('04:00')
  })
})

describe('pickTab', () => {
  const tabs = ['register', 'requests'] as const
  it('uses a known tab', () => expect(pickTab('requests', tabs)).toBe('requests'))
  it('falls back to the first tab', () => {
    expect(pickTab('nope', tabs)).toBe('register')
    expect(pickTab(undefined, tabs)).toBe('register')
    expect(pickTab(['requests'], tabs)).toBe('requests')
  })
})

describe('settings', () => {
  it('sends only what changed', () => {
    const before = settings()
    expect(changedSettings(before, settings())).toEqual({})
    expect(changedSettings(before, settings({ graceMinutes: 10, weeklyOffs: [0] }))).toEqual({ graceMinutes: 10, weeklyOffs: [0] })
    expect(changedSettings(before, settings({ weeklyOffs: [6, 0] }))).toEqual({})
    expect(changedSettings(before, settings({ timesheetsFrom: '2026-03-02' }))).toEqual({ timesheetsFrom: '2026-03-02' })
  })

  it('checks the rules before saving', () => {
    expect(validateSettings(settings())).toBeNull()
    expect(validateSettings(settings({ halfDayMinutes: 500 }))).toMatch(/half day/i)
    expect(validateSettings(settings({ fullDayMinutes: 30 }))).toMatch(/full day/i)
    expect(validateSettings(settings({ regularizationWindowDays: 0 }))).toMatch(/correct/i)
    expect(validateSettings(settings({ shiftStart: '' }))).toMatch(/shift/i)
    expect(validateSettings(settings({ overtimeEnabled: true, overtimeAfterMinutes: 10 }))).toMatch(/overtime/i)
  })
})

describe('errorCode', () => {
  const failure = (data: unknown) => {
    const error = new AxiosError('failed')
    error.response = { data, status: 409 } as AxiosResponse
    return error
  }

  it('reads the code from details (how the API sends it)', () => {
    expect(errorCode(failure({ message: 'closed', details: { code: 'period_closed' } }))).toBe('period_closed')
  })
  it('reads a top-level code too', () => {
    expect(errorCode(failure({ message: 'closed', code: 'period_closed' }))).toBe('period_closed')
  })
  it('is undefined for other errors', () => {
    expect(errorCode(new Error('x'))).toBeUndefined()
    expect(errorCode(failure({ message: 'x', details: [{ path: 'a', message: 'b' }] }))).toBeUndefined()
  })
})
