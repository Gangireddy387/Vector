import { http } from '@/lib/http'
import type { UserSummary } from '@/types/models'

/** A sheet is a draft until it is submitted; a reviewer then approves it or sends it back (`rejected`). */
export type TimesheetStatus = 'draft' | 'submitted' | 'approved' | 'rejected'
/** The board also lists people who have not started a sheet. */
export type BoardStatus = TimesheetStatus | 'missing'
/** `working`, or a day with no expected work; `not_employed` is before the person joined. */
export type TimesheetDayKind = 'working' | 'weekly_off' | 'holiday' | 'not_employed'
export type MissedAction = 'flag' | 'lop'

/** One saved line. `day` is 0..6 with Monday = 0. Times are `HH:mm`; `minutes` is always filled in by the server. */
export interface TimesheetEntry {
  day: number
  projectId: string | null
  project: string
  activity: string | null
  start: string | null
  end: string | null
  minutes: number
  note: string | null
}

/** What we send: give From and To (the server works out the minutes) or a duration. */
export interface TimesheetEntryInput {
  day: number
  projectId?: string | null
  project: string
  activity?: string | null
  start?: string | null
  end?: string | null
  minutes?: number
  note?: string | null
}

export interface Timesheet {
  id: string
  userId: string
  user: UserSummary | null
  /** Monday, `YYYY-MM-DD`. */
  weekStart: string
  status: TimesheetStatus
  entries: TimesheetEntry[]
  totalMinutes: number
  note: string | null
  submittedAt: string | null
  reviewedBy: UserSummary | null
  reviewedAt: string | null
  /** Why the reviewer sent it back. */
  reviewNote: string | null
  createdAt?: string
  updatedAt?: string
}

/** A sheet opened for review: also what attendance recorded each day (Monday first). */
export interface TimesheetDetail extends Timesheet {
  punchedByDay: number[]
  /** The week's days, as in the week response (kind, holiday, punches, expected hours). */
  days?: WeekDay[]
  dueDate?: string
  expectedMinutes?: number
  punchedMinutes?: number
}

/** What one day of the week is, and what attendance and task time logs show for it. */
export interface TimesheetWeekDay {
  date: string
  day: number
  kind: TimesheetDayKind
  holiday: string | null
  /** Has not happened yet in the person's time zone; no time can be logged. */
  future: boolean
  expectedMinutes: number
  punchedMinutes: number
  checkInAt: string | null
  checkOutAt: string | null
  /** Time logged on tasks that day. */
  loggedMinutes: number
}

/** One day of a week, as the week and detail responses describe it. */
export type WeekDay = TimesheetWeekDay

export interface TimesheetProject {
  id: string
  name: string
}

export interface TimesheetWeek {
  weekStart: string
  today: string
  dueDate: string
  overdue: boolean
  required: boolean
  missedAction: MissedAction
  timesheet: Timesheet | null
  canEdit: boolean
  days: TimesheetWeekDay[]
  expectedMinutes: number
  punchedMinutes: number
  /** Last week's entries, for "Copy last week". */
  previousEntries: TimesheetEntry[]
  /** Task time logs grouped by day and project, for "Fill from my task time logs". */
  workLogEntries: TimesheetEntry[]
  projects: TimesheetProject[]
}

export interface SaveWeekInput {
  weekStart: string
  entries: TimesheetEntryInput[]
  note: string | null
}

export interface TimesheetListFilters {
  view: 'mine' | 'team'
  status?: TimesheetStatus
  weekStart?: string
}

export interface BoardRow {
  user: UserSummary
  status: BoardStatus
  timesheetId: string | null
  totalMinutes: number
  submittedAt: string | null
}

export interface TimesheetBoard {
  weekStart: string
  today?: string
  dueDate: string
  rows: BoardRow[]
  counts: Partial<Record<BoardStatus, number>>
  /** `none`: the person does not lead anyone. */
  scope: 'team' | 'all' | 'none'
  /** The missed-timesheet rule, when the server sends it with the board. */
  required?: boolean
  missedAction?: MissedAction
}

export const timesheetsApi = {
  week: (weekStart: string) => http.get<TimesheetWeek>('/timesheets/week', { params: { weekStart } }).then((r) => r.data),
  saveWeek: (input: SaveWeekInput) => http.put<{ timesheet: Timesheet }>('/timesheets/week', input).then((r) => r.data.timesheet),
  submitWeek: (input: SaveWeekInput) =>
    http.post<{ timesheet: Timesheet }>('/timesheets/week/submit', input).then((r) => r.data.timesheet),
  withdraw: (id: string) => http.post<{ timesheet: Timesheet }>(`/timesheets/${id}/withdraw`).then((r) => r.data.timesheet),
  list: (filters: TimesheetListFilters) =>
    http.get<{ timesheets: Timesheet[] }>('/timesheets', { params: filters }).then((r) => r.data.timesheets),
  get: (id: string) => http.get<{ timesheet: TimesheetDetail }>(`/timesheets/${id}`).then((r) => r.data.timesheet),
  board: (weekStart: string) => http.get<TimesheetBoard>('/timesheets/board', { params: { weekStart } }).then((r) => r.data),
  remind: (weekStart: string) => http.post<{ reminded: number }>('/timesheets/remind', { weekStart }).then((r) => r.data),
  approve: (id: string) => http.post<{ timesheet: Timesheet }>(`/timesheets/${id}/approve`).then((r) => r.data.timesheet),
  reject: (id: string, note: string) =>
    http.post<{ timesheet: Timesheet }>(`/timesheets/${id}/reject`, { note }).then((r) => r.data.timesheet),
}
