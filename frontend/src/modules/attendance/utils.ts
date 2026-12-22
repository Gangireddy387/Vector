import { addDays, addMonths, format, parseISO } from 'date-fns'
import axios from 'axios'
import { normalizeTimeZone } from '@/lib/timezone'
import type { DayStatus, HrSettings, HrSettingsPatch, PayrollPeriod, RegularizationStatus } from './attendance.api'

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/**
 * Dialog layout shared by the attendance dialogs. The content column may shrink (`minmax(0,1fr)`), so wide children such
 * as a calendar never push the dialog past the screen. On phones the dialog becomes a bottom sheet that scrolls inside
 * itself (`SHEET_DIALOG`), and a form's actions stay in view at the bottom (`SHEET_FOOTER`). Use `SHEET_DIALOG_PLAIN`
 * for a dialog without a footer, which keeps the home-indicator inset instead.
 */
const SHEET_BASE =
  'grid-cols-[minmax(0,1fr)] max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92dvh] max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:p-4 ' +
  // The shared close button is 28px; on touch screens give it a finger-sized target (it is the dialog's direct `button.absolute` child).
  'pointer-coarse:[&>button.absolute]:top-2 pointer-coarse:[&>button.absolute]:right-2 pointer-coarse:[&>button.absolute]:size-10'
export const SHEET_DIALOG = `${SHEET_BASE} max-sm:pb-0`
export const SHEET_DIALOG_PLAIN = `${SHEET_BASE} max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]`
export const SHEET_FOOTER =
  'max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:border-t max-sm:bg-popover max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]'

/** `SHEET_FOOTER` for a footer that is just Cancel and a main button: side by side on phones. */
export const SHEET_FOOTER_ROW = `${SHEET_FOOTER} max-sm:flex-row max-sm:[&>button]:flex-1`

export interface StatusMeta {
  label: string
  /** Pill used in lists. */
  badge: string
  /** Day cell in the calendar. */
  cell: string
  /** Legend dot. */
  dot: string
}

/** One look for each day status, shared by the calendar, the register and the legend. */
export const STATUS_META: Record<DayStatus, StatusMeta> = {
  present: {
    label: 'Present',
    badge: 'bg-success/15 text-success border-success/30',
    cell: 'bg-success/15 text-success border-success/30',
    dot: 'bg-success',
  },
  half_day: {
    label: 'Half day',
    badge: 'bg-warning/20 text-amber-700 dark:text-warning border-warning/40',
    cell: 'bg-warning/20 text-amber-700 dark:text-warning border-warning/40',
    dot: 'bg-warning',
  },
  absent: {
    label: 'Absent',
    badge: 'bg-destructive/12 text-destructive border-destructive/30',
    cell: 'bg-destructive/12 text-destructive border-destructive/30',
    dot: 'bg-destructive',
  },
  leave: {
    label: 'Paid leave',
    badge: 'bg-info/15 text-info border-info/30',
    cell: 'bg-info/15 text-info border-info/30',
    dot: 'bg-info',
  },
  unpaid_leave: {
    label: 'Unpaid leave',
    badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30',
    cell: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30',
    dot: 'bg-orange-500',
  },
  in_progress: {
    label: 'In progress',
    badge: 'bg-primary/10 text-primary border-primary/30',
    cell: 'bg-primary/10 text-primary border-primary/40',
    dot: 'bg-primary',
  },
  missed_punch: {
    label: 'Missed punch',
    badge: 'bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-400 border-fuchsia-500/30',
    cell: 'bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-400 border-fuchsia-500/30',
    dot: 'bg-fuchsia-500',
  },
  holiday: {
    label: 'Holiday',
    badge: 'bg-violet-500/12 text-violet-700 dark:text-violet-400 border-violet-500/30',
    cell: 'bg-violet-500/12 text-violet-700 dark:text-violet-400 border-violet-500/30',
    dot: 'bg-violet-500',
  },
  weekly_off: {
    label: 'Weekly off',
    badge: 'bg-muted text-muted-foreground border-border',
    cell: 'bg-muted text-muted-foreground border-transparent',
    dot: 'bg-muted-foreground/50',
  },
  upcoming: {
    label: 'Upcoming',
    badge: 'bg-transparent text-muted-foreground border-dashed border-border',
    cell: 'bg-transparent text-muted-foreground/70 border-dashed border-border',
    dot: 'border border-dashed border-muted-foreground bg-transparent',
  },
  not_employed: {
    label: 'Not joined yet',
    badge: 'bg-transparent text-muted-foreground/60 border-transparent',
    cell: 'bg-transparent text-muted-foreground/40 border-transparent',
    dot: 'bg-transparent border border-muted-foreground/30',
  },
}

/** Statuses shown in the calendar legend (in reading order). */
export const LEGEND_STATUSES: DayStatus[] = [
  'present',
  'half_day',
  'absent',
  'missed_punch',
  'leave',
  'unpaid_leave',
  'holiday',
  'weekly_off',
  'in_progress',
  'upcoming',
]

export const leaveRangeLabel = (startDate: string, endDate: string) =>
  startDate === endDate ? dayLabel(startDate) : `${dayLabel(startDate)} – ${dayLabel(endDate)}`

export const LEAVE_TYPE_LABEL: Record<'paid' | 'unpaid', string> = { paid: 'Paid leave', unpaid: 'Unpaid leave' }

export const REGULARIZATION_META: Record<RegularizationStatus, { label: string; variant: 'warning' | 'success' | 'destructive' | 'secondary' }> = {
  pending: { label: 'Pending', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
}

export const statusLabel = (status: DayStatus) => STATUS_META[status].label

/** "7 h 30 m", "45 m", "2 h". */
export function formatMinutes(minutes: number | null | undefined) {
  const total = Math.max(0, Math.round(minutes ?? 0))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (!hours) return `${rest} m`
  return rest ? `${hours} h ${rest} m` : `${hours} h`
}

const round1 = (value: number) => Math.round(value * 10) / 10

/** Minutes as decimal hours, e.g. 450 → "7.5". */
export const minutesToHours = (minutes: number | null | undefined) => String(round1((minutes ?? 0) / 60))

/** Hours with one decimal and no trailing ".0". */
export const formatHours = (hours: number | null | undefined) => String(round1(hours ?? 0))

/** Days may be halves, e.g. 1.5. */
export const formatDays = (days: number | null | undefined) => String(round1(days ?? 0))

const timeFormatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string | undefined, seconds: boolean) {
  const key = `${timeZone ?? ''}|${seconds ? 's' : 'm'}`
  let formatter = timeFormatters.get(key)
  if (!formatter) {
    const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    if (seconds) options.second = '2-digit'
    try {
      formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone })
    } catch {
      formatter = new Intl.DateTimeFormat('en-GB', options)
    }
    timeFormatters.set(key, formatter)
  }
  return formatter
}

/** "09:05" for an ISO timestamp, in the given IANA zone (the viewer's zone when none is given). */
export function timeInZone(value: string | Date | null | undefined, timeZone?: string) {
  if (!value) return '-'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '-'
  return formatterFor(timeZone, false).format(date)
}

/** "09:05:42" - the live clock. */
export const clockInZone = (date: Date, timeZone?: string) => formatterFor(timeZone, true).format(date)

/** "09:05 - 18:12" or "09:05 - ..." while still checked in. */
export function timeRange(checkInAt: string | null | undefined, checkOutAt: string | null | undefined, timeZone?: string) {
  if (!checkInAt) return '-'
  return `${timeInZone(checkInAt, timeZone)} - ${checkOutAt ? timeInZone(checkOutAt, timeZone) : '...'}`
}

/** The zone the browser is in, for "times are shown in your time zone" notes. */
export const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

/** Whether a person's zone is a different clock from the viewer's, so times need a zone label. */
export function zoneDiffers(timeZone: string | null | undefined, viewerZone = viewerTimeZone()) {
  if (!timeZone) return false
  return normalizeTimeZone(timeZone) !== normalizeTimeZone(viewerZone)
}

export const monthOf = (date: string) => date.slice(0, 7)

/** Shifts a `YYYY-MM` by whole months. */
export const shiftMonth = (month: string, delta: number) => format(addMonths(parseISO(`${month}-01`), delta), 'yyyy-MM')

/** "March 2026". */
export const monthLabel = (month: string) => format(parseISO(`${month}-01`), 'MMMM yyyy')

/** "Mon 3 Mar 2026". */
export const dayLabel = (date: string) => format(parseISO(date), 'EEE d MMM yyyy')

/** Empty cells before the 1st when weeks start on Monday (`weekday` is 0 = Sunday). */
export const leadingBlanks = (firstWeekday: number) => (firstWeekday + 6) % 7

/** How far through the working day someone is. */
export function workProgress(workedMinutes: number, fullDayMinutes: number) {
  const full = Math.max(1, fullDayMinutes)
  const worked = Math.max(0, workedMinutes)
  return {
    percent: Math.min(100, Math.round((worked / full) * 100)),
    leftMinutes: Math.max(0, full - worked),
    reached: worked >= full,
  }
}

/**
 * Whether a day can be sent for correction: today or an earlier day that is inside the allowed window, not before they
 * joined, nothing pending yet, and the month is still open.
 */
export function canRequestCorrection(
  day: { date: string; status: DayStatus; pendingRegularization: boolean },
  options: { today: string; periodClosed: boolean; windowDays?: number },
) {
  if (options.periodClosed || day.pendingRegularization) return false
  if (day.status === 'not_employed' || day.status === 'upcoming') return false
  if (day.date > options.today) return false
  if (options.windowDays != null) {
    const oldest = format(addDays(parseISO(options.today), -options.windowDays), 'yyyy-MM-dd')
    if (day.date < oldest) return false
  }
  return true
}

/** Days HR may edit: not before they joined and not in the future. */
export const canEditDay = (day: { date: string; status: DayStatus }, today: string) => day.status !== 'not_employed' && day.date <= today

export type PeriodState = 'closed' | 'ready' | 'blocked' | 'in_progress'

/** Where a month stands on its way to payroll. */
export function periodState(period: Pick<PayrollPeriod, 'closed' | 'ended' | 'pendingRegularizations' | 'pendingLeaveRequests'>): PeriodState {
  if (period.closed) return 'closed'
  if (!period.ended) return 'in_progress'
  return period.pendingRegularizations > 0 || (period.pendingLeaveRequests ?? 0) > 0 ? 'blocked' : 'ready'
}

export const PERIOD_STATE_META: Record<PeriodState, { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' | 'soft' }> = {
  closed: { label: 'Closed', variant: 'secondary' },
  ready: { label: 'Ready to close', variant: 'success' },
  blocked: { label: 'Blocked', variant: 'destructive' },
  in_progress: { label: 'In progress', variant: 'soft' },
}

/** The month to show first in the payroll tab: the latest one that is over, else January. */
export function defaultPayrollMonth(periods: Pick<PayrollPeriod, 'month' | 'ended'>[]) {
  const ended = periods.filter((period) => period.ended).map((period) => period.month)
  return ended.length ? Math.max(...ended) : 1
}

export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

const pad = (value: number) => String(value).padStart(2, '0')

/** Rounds `HH:mm` to the nearest 15 minutes, because the time picker offers quarter-hour slots. */
export function roundToQuarter(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  if (hours === undefined || minutes === undefined || Number.isNaN(hours) || Number.isNaN(minutes)) return time
  const total = Math.min(23 * 60 + 45, Math.round((hours * 60 + minutes) / 15) * 15)
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** `HH:mm` plus some minutes, wrapping past midnight. */
export function addMinutesToTime(time: string, minutes: number) {
  const [hours = 0, mins = 0] = time.split(':').map(Number)
  const total = (((hours * 60 + mins + minutes) % 1440) + 1440) % 1440
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** The `tab` query value if it is one of the allowed tabs, otherwise the first. */
export function pickTab<T extends string>(value: unknown, allowed: readonly T[]): T {
  const raw = Array.isArray(value) ? value[0] : value
  return allowed.find((tab) => tab === raw) ?? allowed[0]!
}

const SETTING_KEYS: (keyof HrSettings)[] = [
  'shiftStart',
  'graceMinutes',
  'fullDayMinutes',
  'halfDayMinutes',
  'weeklyOffs',
  'overtimeEnabled',
  'overtimeAfterMinutes',
  'regularizationWindowDays',
  'annualPaidLeaveDays',
  'timesheetsRequired',
  'timesheetsFrom',
  'timesheetDueWeekday',
  'timesheetMissedAction',
]

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index])
    : a === b

/** Only the settings that differ, because the server accepts a partial update. */
export function changedSettings(original: HrSettings, next: HrSettings): HrSettingsPatch {
  const patch: Record<string, unknown> = {}
  for (const key of SETTING_KEYS) {
    if (!sameValue(original[key], next[key])) patch[key] = next[key]
  }
  return patch as HrSettingsPatch
}

/** The first thing wrong with the rules form, in plain words, or `null` when it can be saved. */
export function validateSettings(settings: HrSettings): string | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.shiftStart)) return 'Choose when the shift starts.'
  if (settings.graceMinutes < 0 || settings.graceMinutes > 240) return 'The grace period must be between 0 and 240 minutes.'
  if (settings.fullDayMinutes < 60 || settings.fullDayMinutes > 1440) return 'A full day must be between 1 and 24 hours.'
  if (settings.halfDayMinutes < 30 || settings.halfDayMinutes > 1440) return 'A half day must be between 30 minutes and 24 hours.'
  if (settings.halfDayMinutes > settings.fullDayMinutes) return 'A half day cannot be longer than a full day.'
  if (settings.overtimeEnabled && (settings.overtimeAfterMinutes < 60 || settings.overtimeAfterMinutes > 1440)) {
    return 'Overtime must start between 1 and 24 hours.'
  }
  if (settings.regularizationWindowDays < 1 || settings.regularizationWindowDays > 180) {
    return 'People can correct between 1 and 180 days back.'
  }
  if (settings.annualPaidLeaveDays < 0 || settings.annualPaidLeaveDays > 365) {
    return 'Paid leave must be between 0 and 365 days a year.'
  }
  return null
}

/** The machine-readable reason for a failed request (e.g. `period_closed`), wherever the server put it. */
export function errorCode(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined
  const body = error.response?.data as { code?: unknown; details?: unknown } | undefined
  if (typeof body?.code === 'string') return body.code
  const details = body?.details as { code?: unknown } | undefined
  return typeof details?.code === 'string' ? details.code : undefined
}

export const isConflict = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 409
