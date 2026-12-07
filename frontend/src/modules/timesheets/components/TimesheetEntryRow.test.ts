import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { blankDraft } from '../timesheet-format'
import TimesheetEntryRow from './TimesheetEntryRow.vue'

const projects = [
  { id: 'p1', name: 'Website' },
  { id: 'p2', name: 'Mobile app' },
]

const mountRow = (overrides: Record<string, unknown> = {}) =>
  mount(TimesheetEntryRow, {
    props: { draft: { ...blankDraft(0), key: 'k1' }, projects, dayLabel: 'Mon 1', idPrefix: 'row', ...overrides },
  })

const lastPatch = (wrapper: ReturnType<typeof mountRow>) => wrapper.emitted('patch')?.at(-1)

describe('TimesheetEntryRow', () => {
  it('clears the typed hours once From and To are both set', async () => {
    const wrapper = mountRow({ draft: { ...blankDraft(0), key: 'k1', start: '09:00', duration: '1:00' } })
    await wrapper.get('input[aria-label="Mon 1: to"]').setValue('11:00')
    expect(lastPatch(wrapper)).toEqual([{ end: '11:00', duration: '' }])
  })

  it('keeps the typed hours while only one time is set', async () => {
    const wrapper = mountRow()
    await wrapper.get('input[aria-label="Mon 1: from"]').setValue('09:00')
    expect(lastPatch(wrapper)).toEqual([{ start: '09:00' }])
  })

  it('takes hours when there are no times', async () => {
    const wrapper = mountRow()
    await wrapper.get('input[aria-label="Mon 1: hours worked"]').setValue('1.5')
    expect(lastPatch(wrapper)).toEqual([{ duration: '1.5' }])
  })

  it('shows the duration of From and To as a pill, and no hours box', () => {
    const wrapper = mountRow({ draft: { ...blankDraft(0), key: 'k1', project: 'Website', start: '09:00', end: '10:30' } })
    expect(wrapper.text()).toContain('1h 30m')
    expect(wrapper.find('input[aria-label="Mon 1: hours worked"]').exists()).toBe(false)
  })

  it('asks for the missing end', () => {
    const wrapper = mountRow({ draft: { ...blankDraft(0), key: 'k1', start: '09:00' } })
    expect(wrapper.text()).toContain('Add end')
    expect(mountRow({ draft: { ...blankDraft(0), key: 'k1', end: '09:00' } }).text()).toContain('Add start')
  })

  it('flags time without a project', () => {
    const flagged = mountRow({ draft: { ...blankDraft(0), key: 'k1', start: '09:00', end: '10:00' } })
    expect(flagged.get('input[aria-label="Mon 1: project"]').attributes('aria-invalid')).toBe('true')
    const fine = mountRow({ draft: { ...blankDraft(0), key: 'k1' } })
    expect(fine.get('input[aria-label="Mon 1: project"]').attributes('aria-invalid')).toBeUndefined()
  })

  it('treats typing as a custom project, unless it is exactly one of the listed projects', async () => {
    const wrapper = mountRow()
    const field = wrapper.get('input[aria-label="Mon 1: project"]')
    await field.setValue('Training')
    expect(lastPatch(wrapper)).toEqual([{ project: 'Training', projectId: null, custom: true }])
    await field.setValue('website')
    expect(lastPatch(wrapper)).toEqual([{ projectId: 'p1', project: 'Website', custom: false }])
  })

  it('suggests listed projects first and picking one sets its id', async () => {
    const wrapper = mountRow({ projectNames: ['Training', 'website'] })
    await wrapper.get('input[aria-label="Mon 1: project"]').trigger('focus')
    const options = wrapper.findAll('[role="option"]')
    expect(options.map((option) => option.text())).toEqual([
      expect.stringContaining('Website'),
      expect.stringContaining('Mobile app'),
      expect.stringContaining('Training'),
    ])
    await options[1]!.trigger('mousedown')
    expect(lastPatch(wrapper)).toEqual([{ projectId: 'p2', project: 'Mobile app', custom: false }])
  })

  it('suggests earlier activities', async () => {
    const wrapper = mountRow({ activityNames: ['Code review', 'Standup'] })
    const field = wrapper.get('input[aria-label="Mon 1: activity"]')
    await field.setValue('stand')
    expect(lastPatch(wrapper)).toEqual([{ activity: 'stand' }])
    await wrapper.setProps({ draft: { ...blankDraft(0), key: 'k1', activity: 'stand' } })
    const options = wrapper.findAll('[role="option"]')
    expect(options).toHaveLength(1)
    await options[0]!.trigger('mousedown')
    expect(lastPatch(wrapper)).toEqual([{ activity: 'Standup' }])
  })

  it('shows a note row on request and can copy and remove', async () => {
    const wrapper = mountRow()
    expect(wrapper.find('input[aria-label="Mon 1: note"]').exists()).toBe(false)
    await wrapper.get('button[aria-label="Add a note"]').trigger('click')
    await wrapper.get('input[aria-label="Mon 1: note"]').setValue('Pairing')
    expect(lastPatch(wrapper)).toEqual([{ note: 'Pairing' }])
    await wrapper.get('button[aria-label="Copy to the next working day"]').trigger('click')
    expect(wrapper.emitted('copy')).toHaveLength(1)
    await wrapper.get('button[aria-label="Remove activity"]').trigger('click')
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('opens the note row when the entry already has a note', () => {
    const wrapper = mountRow({ draft: { ...blankDraft(0), key: 'k1', note: 'Pairing' } })
    expect((wrapper.get('input[aria-label="Mon 1: note"]').element as HTMLInputElement).value).toBe('Pairing')
  })

  it('lists problems and marks the row invalid', () => {
    const wrapper = mountRow({ issues: ['Choose a project'] })
    expect(wrapper.text()).toContain('Choose a project')
    expect(wrapper.attributes('data-invalid')).toBe('true')
  })

  it('marks overlapping rows invalid', () => {
    expect(mountRow({ overlapping: true }).attributes('data-invalid')).toBe('true')
  })

  it('shows a plain summary when read-only', () => {
    const wrapper = mountRow({
      readonly: true,
      draft: { ...blankDraft(0), key: 'k1', project: 'Website', activity: 'QA', start: '09:00', end: '10:00', note: 'Fine' },
    })
    expect(wrapper.text()).toContain('Website')
    expect(wrapper.text()).toContain('QA')
    expect(wrapper.text()).toContain('09:00')
    expect(wrapper.text()).toContain('1h')
    expect(wrapper.text()).toContain('Fine')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
