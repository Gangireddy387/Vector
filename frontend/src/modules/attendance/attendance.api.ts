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

export interface PunchLocation {
  lat: number
  lng: number
  accuracy?: number | null
}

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
  /** Present only for organization admins. */
  checkInIp?: string | null
  checkOutIp?: string | null
  checkInLocation?: PunchLocation | null
  checkOutLocation?: PunchLocation | null
  /** Why they were late, written by the person. */
  lateReason?: string | null
  lateReasonAt?: string | null
  lateReasonStatus?: 'pending' | 'approved' | 'rejected' | null
  lateReasonReviewedAt?: string | null
  lateReasonReviewNote?: string | null
}

export interface LateRequest {
  id: string
  userId: string
  user: UserSummary | null
  workDate: string
  checkInAt: string | null
  lateMinutes: number
  lateReason: string
  lateReasonAt: string | null
  lateReasonStatus: 'pending' | 'approved' | 'rejected'
  lateReasonReviewedAt: string | null
  lateReasonReviewNote: string | null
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

export type LeaveType = 'paid' | 'unpaid'
export type LeaveStatus = RegularizationStatus

export interface LeaveBalance {
  year: number
  entitlement: number
  used: number
  remaining: number
}

export interface LeavePreview {
  startDate: string
  endDate: string
  type: LeaveType
  today: string
  days: number
  workingDates: string[]
  balance: LeaveBalance
  enoughBalance: boolean
}

export interface LeaveRequest {
  id: string
  userId: string
  user: UserSummary | null
  startDate: string
  endDate: string
  type: LeaveType
  reason: string
  days: number
  workingDates: string[]
  status: LeaveStatus
  reviewedBy: UserSummary | null
  reviewedAt: string | null
  reviewNote: string | null
  createdAt: string
}

export interface LeaveInput {
  startDate: string
  endDate: string
  type: LeaveType
  reason: string
}

export interface HrSettings extends AttendanceRulesView {
  overtimeEnabled: boolean
  overtimeAfterMinutes: number
  timesheetsRequired: boolean
  timesheetsFrom: string | null
  /** 0 = Sunday. */
  timesheetDueWeekday: number
  timesheetMissedAction: MissedTimesheetAction
  /** Paid leave days each person can take in a calendar year. */
  annualPaidLeaveDays: number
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
  pendingLeave?: boolean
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
  pendingLeave?: boolean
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
  pendingLeaveRequests?: number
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

export interface HolidayCountry {
  countryCode: string
  name: string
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
  punchIn: (workMode: WorkMode, location?: PunchLocation) =>
    http.post<{ record: AttendanceRecord }>('/attendance/punch-in', { workMode, ...(location ? { location } : {}) }).then((r) => r.data.record),
  punchOut: (location?: PunchLocation) =>
    http.post<{ record: AttendanceRecord }>('/attendance/punch-out', location ? { location } : {}).then((r) => r.data.record),
  submitLateReason: (reason: string, workDate?: string) =>
    http.post<{ record: AttendanceRecord }>('/attendance/late-reason', { reason, ...(workDate ? { workDate } : {}) }).then((r) => r.data.record),
  listLateRequests: (status?: 'pending' | 'approved' | 'rejected') =>
    http.get<{ lateRequests: LateRequest[] }>('/attendance/late-requests', { params: { status } }).then((r) => r.data.lateRequests),
  approveLateRequest: (id: string, note?: string) =>
    http
      .post<{ lateRequest: LateRequest }>(`/attendance/late-requests/${id}/approve`, note?.trim() ? { note: note.trim() } : {})
      .then((r) => r.data.lateRequest),
  rejectLateRequest: (id: string, note?: string) =>
    http
      .post<{ lateRequest: LateRequest }>(`/attendance/late-requests/${id}/reject`, note?.trim() ? { note: note.trim() } : {})
      .then((r) => r.data.lateRequest),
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

  listLeave: (view: 'mine' | 'team', status?: LeaveStatus) =>
    http.get<{ leave: LeaveRequest[] }>('/attendance/leave', { params: { view, status } }).then((r) => r.data.leave),
  leaveBalance: (year?: number) =>
    http.get<{ balance: LeaveBalance }>('/attendance/leave/balance', { params: { year } }).then((r) => r.data.balance),
  previewLeave: (input: { startDate: string; endDate: string; type: LeaveType }) =>
    http.get<LeavePreview>('/attendance/leave/preview', { params: input }).then((r) => r.data),
  requestLeave: (input: LeaveInput) => http.post<{ leave: LeaveRequest }>('/attendance/leave', input).then((r) => r.data.leave),
  cancelLeave: (id: string) => http.post<{ leave: LeaveRequest }>(`/attendance/leave/${id}/cancel`).then((r) => r.data.leave),
  approveLeave: (id: string) => http.post<{ leave: LeaveRequest }>(`/attendance/leave/${id}/approve`).then((r) => r.data.leave),
  rejectLeave: (id: string, note?: string) =>
    http.post<{ leave: LeaveRequest }>(`/attendance/leave/${id}/reject`, { note: note?.trim() || undefined }).then((r) => r.data.leave),
  listAway: (from: string, to: string) =>
    http.get<{ away: LeaveRequest[] }>('/attendance/leave/away', { params: { from, to } }).then((r) => r.data.away),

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
  holidayCountries: () =>
    http.get<{ countries: HolidayCountry[] }>('/attendance/holidays/countries').then((r) => r.data.countries),
  onlineHolidays: (country: string, year: number) =>
    http.get<{ holidays: HolidayInput[] }>('/attendance/holidays/online', { params: { country, year } }).then((r) => r.data.holidays),
  parseHolidayFile: (file: File, year: number) => {
    const form = new FormData()
    form.append('file', file)
    form.append('year', String(year))
    return http.post<{ holidays: HolidayInput[] }>('/attendance/holidays/parse', form).then((r) => r.data.holidays)
  },
  importHolidays: (holidays: HolidayInput[]) =>
    http.post<{ added: number; skipped: number }>('/attendance/holidays/import', { holidays }).then((r) => r.data),

  listPeriods: (year: number) =>
    http.get<{ periods: PayrollPeriod[] }>('/attendance/periods', { params: { year } }).then((r) => r.data.periods),
  closePeriod: (year: number, month: number) =>
    http.post(`/attendance/periods/${year}/${month}/close`).then((r) => r.data),
  reopenPeriod: (year: number, month: number) =>
    http.post(`/attendance/periods/${year}/${month}/reopen`).then((r) => r.data),
  payrollSummary: (month: string) =>
    http.get<{ summary: PayrollSummary }>('/attendance/payroll-summary', { params: { month } }).then((r) => r.data.summary),
  payrollExport: (month: string, format: 'csv' | 'xlsx' | 'doc' | 'json') =>
    http.get<Blob>('/attendance/payroll-summary', { params: { month, format }, responseType: 'blob' }).then((r) => r.data),
  /** The CSV needs the sign-in header, so it is fetched as a blob and saved from an object URL (a plain link cannot). */
  payrollCsv: (month: string) =>
    http
      .get<Blob>('/attendance/payroll-summary', { params: { month, format: 'csv' }, responseType: 'blob' })
      .then((r) => r.data)
      .catch(blobError),
}
