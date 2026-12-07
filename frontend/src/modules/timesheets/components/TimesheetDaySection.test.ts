import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { blankDraft } from '../timesheet-format'
import type { DayInfo } from '../timesheet-grid'
import TimesheetDaySection from './TimesheetDaySection.vue'

const day = (overrides: Partial<DayInfo> = {}): DayInfo => ({
  date: '2026-12-07',
  day: 0,
  kind: 'working',
  holiday: null,
  future: false,
  expectedMinutes: 480,
  checkInAt: null,
  checkOutAt: null,
  ...overrides,
})

const entry = (key: string, overrides: Record<string, unknown> = {}) => ({ ...blankDraft(0), key, project: 'Website', ...overrides })

const mountDay = (props: Record<string, unknown> = {}) => mount(TimesheetDaySection, { props: { day: day(), entries: [], ...props } })

describe('TimesheetDaySection', () => {
  it('shows the weekday, the day total and the hours expected', () => {
    const wrapper = mountDay({ entries: [entry('a', { start: '09:00', end: '12:30' })] })
    expect(wrapper.text()).toContain('Monday')
    expect(wrapper.text()).toContain('3:30')
    expect(wrapper.text()).toContain('of 8h')
  })

  it('marks today', () => {
    expect(mountDay({ today: '2026-12-07' }).text()).toContain('Today')
    expect(mountDay({ today: '2026-12-08' }).text()).not.toContain('Today')
  })

  it('tells weekly offs, holidays and days before joining apart', () => {
    expect(mountDay({ day: day({ kind: 'weekly_off', expectedMinutes: 0 }) }).text()).toContain('Weekly off')
    const holiday = mountDay({ day: day({ kind: 'holiday', holiday: 'Christmas', expectedMinutes: 0 }) })
    expect(holiday.text()).toContain('Holiday')
    expect(holiday.text()).toContain('Christmas')
    expect(mountDay({ day: day({ kind: 'not_employed', expectedMinutes: 0 }) }).text()).toContain('Before you joined')
  })

  it('adds an activity on working days and off days, but not on locked days', async () => {
    const working = mountDay()
    await working.get('button').trigger('click')
    expect(working.emitted('add')).toHaveLength(1)
    expect(working.text()).toContain('Add activity')

    const off = mountDay({ day: day({ kind: 'weekly_off', expectedMinutes: 0 }) })
    expect(off.text()).toContain('Add activity')

    const future = mountDay({ day: day({ future: true }) })
    expect(future.text()).toContain('Upcoming')
    expect(future.text()).not.toContain('Add activity')
    expect(mountDay({ day: day({ kind: 'not_employed' }) }).text()).not.toContain('Add activity')
  })

  it('disables adding once the sheet is full', () => {
    expect(mountDay({ canAdd: false }).get('button').attributes('disabled')).toBeDefined()
  })

  it('shows the punched window in local time', () => {
    const wrapper = mountDay({ day: day({ checkInAt: '2026-12-07T09:00:00', checkOutAt: '2026-12-07T17:30:00' }) })
    expect(wrapper.text()).toContain('09:00 – 17:30')
  })

  it('draws the timeline only when something is timed', () => {
    expect(mountDay({ entries: [entry('a', { duration: '2' })] }).find('[role="img"]').exists()).toBe(false)
    const timed = mountDay({ entries: [entry('a', { start: '09:00', end: '10:00' })] })
    expect(timed.get('[role="img"]').attributes('aria-label')).toContain('Website · 09:00–10:00')
  })

  it('says when times overlap', () => {
    const overlapping = mountDay({ entries: [entry('a', { start: '09:00', end: '11:00' }), entry('b', { start: '10:00', end: '12:00' })] })
    expect(overlapping.text()).toContain('Some of these times overlap.')
    expect(overlapping.findAll('[data-invalid="true"]')).toHaveLength(2)
    const apart = mountDay({ entries: [entry('a', { start: '09:00', end: '10:00' }), entry('b', { start: '10:00', end: '12:00' })] })
    expect(apart.text()).not.toContain('overlap')
  })

  it('passes row changes up with the entry key', async () => {
    const wrapper = mountDay({ entries: [entry('a'), entry('b')] })
    await wrapper.findAll('input[aria-label="Mon 7: activity"]')[1]!.setValue('QA')
    expect(wrapper.emitted('patch')?.at(-1)).toEqual(['b', { activity: 'QA' }])
    await wrapper.findAll('button[aria-label="Copy to the next working day"]')[0]!.trigger('click')
    expect(wrapper.emitted('copy')?.at(-1)).toEqual(['a'])
    await wrapper.findAll('button[aria-label="Remove activity"]')[1]!.trigger('click')
    expect(wrapper.emitted('remove')?.at(-1)).toEqual(['b'])
  })

  it('shows row problems except the overlap message, which the day says once', () => {
    const wrapper = mountDay({
      entries: [entry('a')],
      issues: { a: ['Choose a project', 'Overlaps another timed entry on this day'] },
      dayIssues: ['A day cannot have more than 24 hours'],
    })
    expect(wrapper.text()).toContain('Choose a project')
    expect(wrapper.text()).not.toContain('Overlaps another timed entry')
    expect(wrapper.text()).toContain('A day cannot have more than 24 hours')
  })

  describe('readonly', () => {
    it('renders text rows with no inputs or actions', () => {
      const wrapper = mountDay({
        readonly: true,
        entries: [entry('a', { activity: 'QA', start: '09:00', end: '10:00', note: 'Fine' })],
      })
      expect(wrapper.text()).toContain('Website')
      expect(wrapper.text()).toContain('QA')
      expect(wrapper.text()).toContain('1h')
      expect(wrapper.text()).toContain('Fine')
      expect(wrapper.find('input').exists()).toBe(false)
      expect(wrapper.find('button').exists()).toBe(false)
    })

    it('says so when nothing was logged', () => {
      expect(mountDay({ readonly: true }).text()).toContain('Nothing logged')
      expect(mountDay({ readonly: true, day: day({ kind: 'weekly_off', expectedMinutes: 0 }) }).text()).toContain('Weekly off')
    })
  })
})
