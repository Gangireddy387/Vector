import axios from 'axios'
import { http } from '@/lib/http'
import type { UserSummary } from '@/types/models'

/** What a day counts as for one person. */
export type DayStatus =
  | 'present'
  | 'half_day'
  | 'absent'
  | 'leave'
  | 'unpaid_leave'
  | 'in_progress'
  | 'missed_punch'
  | 'holiday'
  | 'weekly_off'
  | 'upcoming'
  | 'not_employed'

/** Statuses HR can set by hand on a day. */
export type EditableStatus = 'present' | 'half_day' | 'absent' | 'leave' | 'unpaid_leave'

export type WorkMode = 'office' | 'remote'
export type RegularizationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'
export type MissedTimesheetAction = 'flag' | 'lop'

export interface AttendanceRecord {
  id: string
  userId: string
  workDate: string
  checkInAt: string | null
  checkOutAt: string | null
  workedMinutes: number
  lateMinutes: number
  overtimeMinutes: number
  status: EditableStatus | null
  source: string
  workMode: WorkMode
  note: string | null
}

export interface HolidayRef {
  id: string
  name: string
  isOptional: boolean
}

export interface Holiday extends HolidayRef {
  date: string
}

/** The rules the punch card and calendar need (a subset of `HrSettings`). */
export interface AttendanceRulesView {
  shiftStart: string
  graceMinutes: number
  fullDayMinutes: number
  halfDayMinutes: number
  weeklyOffs: number[]
  regularizationWindowDays: number
}

export interface HrSettings extends AttendanceRulesView {
  overtimeEnabled: boolean
  overtimeAfterMinutes: number
  timesheetsRequired: boolean
  timesheetsFrom: string | null
  /** 0 = Sunday. */
  timesheetDueWeekday: number
  timesheetMissedAction: MissedTimesheetAction
}

export interface TodayState {
  date: string
  now: string
  timeZone: string
  record: AttendanceRecord | null
  openRecord: AttendanceRecord | null
  punchedIn: boolean
  holiday: HolidayRef | null
  weeklyOff: boolean
  periodClosed: boolean
  settings: AttendanceRulesView
}

export interface CalendarDay {
  date: string
  /** 0 = Sunday. */
  weekday: number
  status: DayStatus
  holiday: HolidayRef | null
  record: AttendanceRecord | null
  pendingRegularization: boolean
}

export interface MonthSummary {
  present: number
  halfDay: number
  absent: number
  leave: number
  unpaidLeave: number
  holiday: number
  weeklyOff: number
  missedPunch: number
  late: number
  remote: number
  overtimeMinutes: number
  workedMinutes: number
  employedDays: number
  lopDays: number
  payableDays: number
}

export interface CalendarMonth {
  month: string
  start: string
  end: string
  today: string
  userId: string
  /** The IANA zone of the person this calendar belongs to; their punch times are shown in it. */
  timeZone: string
  days: CalendarDay[]
  summary: MonthSummary
  periodClosed: boolean
  closedAt: string | null
  settings: AttendanceRulesView
}

export type DailyStatusCounts = Partial<Record<DayStatus, number>>

export interface DailyRow {
  user: UserSummary
  /** The person's own IANA zone. */
  timeZone: string
  status: DayStatus
  record: AttendanceRecord | null
  pendingRegularization: boolean
}

export interface DailyRegister {
  date: string
  rows: DailyRow[]
  counts: DailyStatusCounts
  holiday?: HolidayRef | null
  /** `all` = HR sees everyone, `team` = the people who report to you, `none` = nobody. */
  scope: 'all' | 'team' | 'none'
}

export interface Regularization {
  id: string
  userId: string
  user: UserSummary | null
  workDate: string
  checkInAt: string
  checkOutAt: string
  reason: string
  status: RegularizationStatus
  reviewedBy: UserSummary | null
  reviewedAt: string | null
  reviewNote: string | null
  createdAt: string
}

export interface PeriodSummaryTotals {
  employees: number
  present: number
  halfDay: number
  absent: number
  leave: number
  unpaidLeave: number
  missedPunch: number
  late: number
  overtimeHours: number
  lopDays: number
  withWarnings: number
}

export interface PayrollPeriod {
  year: number
  month: number
  closed: boolean
  closedAt: string | null
  closedBy: UserSummary | null
  summary: PeriodSummaryTotals | null
  /** The month is over (its last day has passed). */
  ended: boolean
  pendingRegularizations: number
}

export interface PayrollRow {
  user: Pick<UserSummary, 'id' | 'name' | 'email' | 'title'>
  employedDays: number
  present: number
  halfDay: number
  absent: number
  leave: number
  unpaidLeave: number
  holiday: number
  weeklyOff: number
  missedPunch: number
  late: number
  remote: number
  workedHours: number
  overtimeHours: number
  attendanceLopDays: number
  timesheetLopDays: number
  lopDays: number
  payableDays: number
  timesheetApprovedHours: number
  timesheetPendingHours: number
  missedTimesheetWeeks: string[]
  pendingTimesheetWeeks: string[]
  warnings: string[]
}

export interface PayrollSummary {
  month: string
  start: string
  end: string
  closed: boolean
  closedAt: string | null
  closedBy: UserSummary | null
  settings: { timesheetsRequired: boolean; timesheetMissedAction: MissedTimesheetAction }
  rows: PayrollRow[]
  totals: PeriodSummaryTotals
}

export interface RegularizationInput {
  workDate: string
  checkIn: string
  checkOut: string
  reason: string
}

export interface SaveRecordInput {
  userId: string
  workDate: string
  checkIn?: string
  checkOut?: string
  status?: EditableStatus
  workMode?: WorkMode
  note: string
}

export interface HolidayInput {
  date: string
  name: string
  isOptional: boolean
}

export type HrSettingsPatch = Partial<HrSettings>

/** Turns a failed blob download into the server's message instead of "Something went wrong". */
async function blobError(error: unknown): Promise<never> {
  let message: string | null = null
  if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
    try {
      message = (JSON.parse(await error.response.data.text()) as { message?: string }).message ?? null
    } catch {
      message = null
    }
  }
  throw message ? new Error(message) : error
}

export const attendanceApi = {
  access: () => http.get<{ hr: boolean; reviewer: boolean }>('/hr/access').then((r) => r.data),

  today: () => http.get<TodayState>('/attendance/today').then((r) => r.data),
  punchIn: (workMode: WorkMode) =>
    http.post<{ record: AttendanceRecord }>('/attendance/punch-in', { workMode }).then((r) => r.data.record),
  punchOut: () => http.post<{ record: AttendanceRecord }>('/attendance/punch-out').then((r) => r.data.record),
  calendar: (month: string, userId?: string) =>
    http.get<CalendarMonth>('/attendance/calendar', { params: { month, userId } }).then((r) => r.data),

  daily: (date: string, search?: string) =>
    http
      .get<DailyRegister>('/attendance/daily', { params: { date, search: search?.trim() || undefined } })
      .then((r) => r.data),
  saveRecord: (input: SaveRecordInput) =>
    http.put<{ record: AttendanceRecord }>('/attendance/records', input).then((r) => r.data.record),
  removeRecord: (recordId: string) => http.delete(`/attendance/records/${recordId}`),

  listRegularizations: (view: 'mine' | 'team', status?: RegularizationStatus) =>
    http
      .get<{ regularizations: Regularization[] }>('/attendance/regularizations', { params: { view, status } })
      .then((r) => r.data.regularizations),
  requestRegularization: (input: RegularizationInput) =>
    http.post<{ regularization: Regularization }>('/attendance/regularizations', input).then((r) => r.data.regularization),
  cancelRegularization: (id: string) =>
    http.post<{ regularization: Regularization }>(`/attendance/regularizations/${id}/cancel`).then((r) => r.data.regularization),
  approveRegularization: (id: string) =>
    http
      .post<{ regularization: Regularization; record: AttendanceRecord }>(`/attendance/regularizations/${id}/approve`)
      .then((r) => r.data),
  rejectRegularization: (id: string, note?: string) =>
    http
      .post<{ regularization: Regularization }>(`/attendance/regularizations/${id}/reject`, { note: note?.trim() || undefined })
      .then((r) => r.data.regularization),

  getSettings: () => http.get<{ settings: HrSettings }>('/attendance/settings').then((r) => r.data.settings),
  updateSettings: (patch: HrSettingsPatch) =>
    http.put<{ settings: HrSettings }>('/attendance/settings', patch).then((r) => r.data.settings),

  listHolidays: (year: number) =>
    http.get<{ holidays: Holiday[] }>('/attendance/holidays', { params: { year } }).then((r) => r.data.holidays),
  createHoliday: (input: HolidayInput) =>
    http.post<{ holiday: Holiday }>('/attendance/holidays', input).then((r) => r.data.holiday),
  updateHoliday: (id: string, patch: Partial<HolidayInput>) =>
    http.patch<{ holiday: Holiday }>(`/attendance/holidays/${id}`, patch).then((r) => r.data.holiday),
  removeHoliday: (id: string) => http.delete(`/attendance/holidays/${id}`),

  listPeriods: (year: number) =>
    http.get<{ periods: PayrollPeriod[] }>('/attendance/periods', { params: { year } }).then((r) => r.data.periods),
  closePeriod: (year: number, month: number) =>
    http.post(`/attendance/periods/${year}/${month}/close`).then((r) => r.data),
  reopenPeriod: (year: number, month: number) =>
    http.post(`/attendance/periods/${year}/${month}/reopen`).then((r) => r.data),
  payrollSummary: (month: string) =>
    http.get<{ summary: PayrollSummary }>('/attendance/payroll-summary', { params: { month } }).then((r) => r.data.summary),
  /** The CSV needs the sign-in header, so it is fetched as a blob and saved from an object URL (a plain link cannot). */
  payrollCsv: (month: string) =>
    http
      .get<Blob>('/attendance/payroll-summary', { params: { month, format: 'csv' }, responseType: 'blob' })
      .then((r) => r.data)
      .catch(blobError),
}
