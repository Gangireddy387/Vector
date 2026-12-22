import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { CalendarDay, CalendarMonth, DailyRegister, TodayState } from './attendance.api'

const api = vi.hoisted(() => ({
  today: vi.fn(),
  calendar: vi.fn(),
  listRegularizations: vi.fn(),
  listLeave: vi.fn(),
  leaveBalance: vi.fn(),
  punchIn: vi.fn(),
  punchOut: vi.fn(),
  daily: vi.fn(),
  listPeriods: vi.fn(),
  payrollSummary: vi.fn(),
  payrollCsv: vi.fn(),
}))

vi.mock('./attendance.api', async (importOriginal) => ({ ...(await importOriginal<typeof import('./attendance.api')>()), attendanceApi: api }))

const hrAccess = vi.hoisted(() => ({ value: { hr: false, reviewer: false } }))
vi.mock('@/lib/hr-access', () => ({
  useHrAccess: () => ({ access: ref(hrAccess.value), loaded: ref(true), load: vi.fn() }),
}))

vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// Components are imported lazily below; the first import can be slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const RouterLink = { props: ['to'], template: '<a><slot /></a>' }
const routerStubs = { stubs: { RouterLink } }

const record = { id: 'r', userId: 'me', workDate: '2026-03-12', checkInAt: '2026-03-12T03:30:00.000Z', checkOutAt: null, workedMinutes: 0, lateMinutes: 20, overtimeMinutes: 0, status: null, source: 'web', workMode: 'office' as const, note: null }

const rules = { shiftStart: '09:00', graceMinutes: 15, fullDayMinutes: 480, halfDayMinutes: 240, weeklyOffs: [0, 6], regularizationWindowDays: 45 }

const todayState = (overrides: Partial<TodayState> = {}): TodayState => ({
  date: '2026-03-12',
  now: '2026-03-12T04:30:00.000Z',
  timeZone: 'Asia/Kolkata',
  record: null,
  openRecord: null,
  punchedIn: false,
  holiday: null,
  weeklyOff: false,
  periodClosed: false,
  settings: rules,
  ...overrides,
})

const day = (date: string, overrides: Partial<CalendarDay> = {}): CalendarDay => ({
  date,
  weekday: new Date(`${date}T12:00:00Z`).getUTCDay(),
  status: 'present',
  holiday: null,
  record: null,
  pendingRegularization: false,
  ...overrides,
})

const month = (overrides: Partial<CalendarMonth> = {}): CalendarMonth => ({
  month: '2026-03',
  start: '2026-03-01',
  end: '2026-03-31',
  today: '2026-03-12',
  userId: 'me',
  timeZone: 'Asia/Kolkata',
  days: [day('2026-03-02'), day('2026-03-03', { status: 'holiday', holiday: { id: 'h', name: 'Founders Day', isOptional: false } }), day('2026-03-04', { status: 'absent' })],
  summary: {
    present: 1, halfDay: 0, absent: 1, leave: 0, unpaidLeave: 0, holiday: 1, weeklyOff: 0, missedPunch: 0, late: 0, remote: 0,
    overtimeMinutes: 0, workedMinutes: 480, employedDays: 3, lopDays: 1, payableDays: 2,
  },
  periodClosed: false,
  closedAt: null,
  settings: rules,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  hrAccess.value = { hr: false, reviewer: false }
  api.listRegularizations.mockResolvedValue([])
  api.listLeave.mockResolvedValue([])
  api.leaveBalance.mockResolvedValue({ year: 2026, entitlement: 18, used: 0, remaining: 18 })
})

describe('AttendanceCalendar', () => {
  it('lays out days on a Monday-first grid and emits only for selectable days', async () => {
    const { default: AttendanceCalendar } = await import('./components/AttendanceCalendar.vue')
    const wrapper = mount(AttendanceCalendar, {
      props: { days: month().days, today: '2026-03-12', selectable: (d: CalendarDay) => d.status === 'absent' },
    })
    // Only the absent day is a button; the holiday name is shown in its cell.
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.text()).toContain('Founders Day')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ date: '2026-03-04' })
  })
})

describe('PunchCard', () => {
  it('offers check in when idle and check out when punched in', async () => {
    const { default: PunchCard } = await import('./components/PunchCard.vue')
    const idle = mount(PunchCard, { props: { today: todayState(), busy: false } })
    expect(idle.text()).toContain('Check in')
    expect(idle.text()).toContain('Not checked in')

    const working = mount(PunchCard, { props: { today: todayState({ punchedIn: true, openRecord: record, record }), busy: false } })
    expect(working.text()).toContain('Check out')
    expect(working.text()).toContain('Checked in since 09:00')
    expect(working.text()).toContain('Late 20 m')
    expect(working.text()).toContain('8 h goal')
  })

  it('disables punching when the month is closed', async () => {
    const { default: PunchCard } = await import('./components/PunchCard.vue')
    const wrapper = mount(PunchCard, { props: { today: todayState({ periodClosed: true }), busy: false } })
    expect(wrapper.text()).toContain('HR has closed this month')
    const button = wrapper.findAll('button').find((b) => b.text().includes('Check in'))
    expect(button?.attributes('disabled')).toBeDefined()
  })
})

describe('MyAttendancePage', () => {
  it('loads today, the month and my requests, and shows the HR links by access', async () => {
    hrAccess.value = { hr: true, reviewer: true }
    api.today.mockResolvedValue(todayState())
    api.calendar.mockResolvedValue(month())
    const { default: MyAttendancePage } = await import('./pages/MyAttendancePage.vue')
    const wrapper = mount(MyAttendancePage, { global: routerStubs })
    await flushPromises()
    expect(api.calendar).toHaveBeenCalledWith('2026-03')
    expect(wrapper.text()).toContain('This month')
    expect(wrapper.text()).toContain('Payable days')
    expect(wrapper.text()).toContain('Team attendance')
    expect(wrapper.text()).toContain('HR and payroll')
    expect(wrapper.text()).toContain('No correction requests')
    expect(wrapper.text()).toContain('Paid leave left')
    expect(wrapper.text()).toContain('No leave requests')
  })

  it('shows an error state with a retry when today fails', async () => {
    api.today.mockRejectedValue(new Error('boom'))
    api.calendar.mockResolvedValue(month())
    const { default: MyAttendancePage } = await import('./pages/MyAttendancePage.vue')
    const wrapper = mount(MyAttendancePage, { global: routerStubs })
    await flushPromises()
    expect(wrapper.text()).toContain('Attendance did not load')
    expect(wrapper.text()).toContain('Try again')
  })
})

describe('TeamAttendancePage', () => {
  const register: DailyRegister = {
    date: '2026-03-12',
    scope: 'team',
    counts: { present: 1 },
    rows: [{ user: { id: 'u1', name: 'Asha Rao', email: 'asha@example.test', avatarColor: '#4f46e5' }, timeZone: 'Europe/London', status: 'present', record: { ...record, checkInAt: '2026-03-12T09:05:00.000Z', checkOutAt: '2026-03-12T17:30:00.000Z' }, pendingRegularization: true }],
  }

  it('shows an empty state to people who review nobody', async () => {
    hrAccess.value = { hr: false, reviewer: false }
    const { default: TeamAttendancePage } = await import('./pages/TeamAttendancePage.vue')
    const wrapper = mount(TeamAttendancePage, { global: { plugins: [createPinia()], ...routerStubs, mocks: { $route: { query: {} } } } })
    await flushPromises()
    expect(wrapper.text()).toContain('Only team leads')
  })

  it('lists the register for reviewers', async () => {
    hrAccess.value = { hr: false, reviewer: true }
    api.daily.mockResolvedValue(register)
    const { default: TeamRegisterTab } = await import('./components/TeamRegisterTab.vue')
    const wrapper = mount(TeamRegisterTab, { props: { canEdit: false }, global: { plugins: [createPinia()] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Asha Rao')
    expect(wrapper.text()).toContain('Request pending')
    expect(wrapper.text()).toContain('People who report to you')
    // Punch times are in the person's zone (London), and labelled because it differs from the viewer's.
    expect(wrapper.text()).toContain('09:05')
    expect(wrapper.text()).toContain('Times in Europe/London')
    expect(wrapper.emitted('loaded')?.[0]).toEqual(['team'])
  })
})

describe('EditDayDialog', () => {
  it('labels the time inputs with the persons zone and prefills the existing times in it', async () => {
    const { default: EditDayDialog } = await import('./components/EditDayDialog.vue')
    const wrapper = mount(EditDayDialog, {
      props: {
        open: true,
        user: { id: 'u1', name: 'Asha Rao', email: 'asha@example.test', avatarColor: '#4f46e5' },
        date: '2026-03-12',
        timeZone: 'Asia/Kolkata',
        record: { ...record, checkInAt: '2026-03-12T03:35:00.000Z', checkOutAt: '2026-03-12T12:45:00.000Z' },
      },
      attachTo: document.body,
    })
    await flushPromises()
    const inputs = Array.from(document.body.querySelectorAll<HTMLInputElement>('input[type="time"]'))
    expect(inputs.map((input) => input.value)).toEqual(['09:05', '18:15'])
    expect(inputs[0]!.getAttribute('aria-label')).toBe('Check-in time in Asia/Kolkata')
    expect(document.body.textContent).toContain('Check-in (Asia/Kolkata)')
    wrapper.unmount()
  })
})

describe('HrPayrollTab', () => {
  it('shows month states and downloads the CSV through the API', async () => {
    const periods = Array.from({ length: 12 }, (_, index) => ({
      year: 2026,
      month: index + 1,
      closed: index === 0,
      closedAt: index === 0 ? '2026-02-02T05:00:00.000Z' : null,
      closedBy: null,
      summary: null,
      ended: index < 2,
      pendingRegularizations: index === 1 ? 2 : 0,
    }))
    api.listPeriods.mockResolvedValue(periods)
    api.payrollSummary.mockResolvedValue({
      month: '2026-02', start: '2026-02-01', end: '2026-02-28', closed: false, closedAt: null, closedBy: null,
      settings: { timesheetsRequired: false, timesheetMissedAction: 'flag' }, rows: [],
      totals: { employees: 0, present: 0, halfDay: 0, absent: 0, leave: 0, unpaidLeave: 0, missedPunch: 0, late: 0, overtimeHours: 0, lopDays: 0, withWarnings: 0 },
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-03-12T05:00:00Z'))
    const { default: HrPayrollTab } = await import('./components/HrPayrollTab.vue')
    const wrapper = mount(HrPayrollTab, { global: routerStubs })
    await flushPromises()
    vi.useRealTimers()
    expect(api.listPeriods).toHaveBeenCalledWith(2026)
    expect(wrapper.text()).toContain('Closed')
    expect(wrapper.text()).toContain('Blocked')
    expect(wrapper.text()).toContain('2 correction requests waiting')
    expect(api.payrollSummary).toHaveBeenCalledWith('2026-02')
    expect(wrapper.text()).toContain('numbers are live')
    expect(wrapper.text()).toContain('Close a finished month')
  })
})
