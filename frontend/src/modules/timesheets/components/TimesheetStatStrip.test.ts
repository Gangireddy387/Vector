import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimesheetStatStrip, { type StatStripItem } from './TimesheetStatStrip.vue'

const items: StatStripItem[] = [
  { key: 'submitted', label: 'Submitted', value: 3 },
  { key: 'approved', label: 'Approved', value: 5, tone: 'success' },
  { key: 'draft', label: 'Draft', value: 0, hint: 'Private' },
]

describe('TimesheetStatStrip', () => {
  it('is a plain list of figures by default', () => {
    const wrapper = mount(TimesheetStatStrip, { props: { items, label: 'Summary' } })
    expect(wrapper.element.tagName).toBe('DL')
    expect(wrapper.attributes('aria-label')).toBe('Summary')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toContain('Submitted')
    expect(wrapper.text()).toContain('Private')
  })

  it('turns the figures into toggle buttons when selectable', async () => {
    const wrapper = mount(TimesheetStatStrip, { props: { items, label: 'By status', selectable: true, selected: 'approved' } })
    const buttons = wrapper.findAll('button')
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(wrapper.attributes('role')).toBe('group')

    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('select')?.at(-1)).toEqual(['submitted'])
    // Picking the active one again clears the filter.
    await buttons[1]!.trigger('click')
    expect(wrapper.emitted('select')?.at(-1)).toEqual([null])
  })
})
