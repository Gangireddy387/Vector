import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimesheetDecision from './TimesheetDecision.vue'

const mountDecision = (props: Record<string, unknown> = {}) => mount(TimesheetDecision, { props: { personName: 'Asha', ...props } })

const radio = (wrapper: ReturnType<typeof mountDecision>, label: string) =>
  wrapper.findAll('[role="radio"]').find((node) => node.text().startsWith(label))!
const confirmButton = (wrapper: ReturnType<typeof mountDecision>) => wrapper.findAll('button').at(-1)!

describe('TimesheetDecision', () => {
  it('is a radio group with both choices and nothing chosen at first', () => {
    const wrapper = mountDecision()
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(true)
    const radios = wrapper.findAll('[role="radio"]')
    expect(radios.map((node) => node.attributes('aria-checked'))).toEqual(['false', 'false'])
    expect(radios[0]!.text()).toContain('Approve')
    expect(radios[1]!.text()).toContain('Send back')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('approves without asking for a reason', async () => {
    const wrapper = mountDecision()
    await radio(wrapper, 'Approve').trigger('click')
    expect(radio(wrapper, 'Approve').attributes('aria-checked')).toBe('true')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(confirmButton(wrapper).text()).toContain('Approve timesheet')
    expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
    await confirmButton(wrapper).trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([['approve', '']])
  })

  it('needs a reason of at least three characters to send back', async () => {
    const wrapper = mountDecision()
    await radio(wrapper, 'Send back').trigger('click')
    expect(confirmButton(wrapper).text()).toContain('Send back')
    expect(wrapper.get('textarea').attributes('aria-required')).toBe('true')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.get('textarea').setValue('  ab  ')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await confirmButton(wrapper).trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await wrapper.get('textarea').setValue('  Tuesday is missing the client call ')
    expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
    await confirmButton(wrapper).trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([['send_back', 'Tuesday is missing the client call']])
  })

  it('does not send a typed reason along when the choice changes to approve', async () => {
    const wrapper = mountDecision()
    await radio(wrapper, 'Send back').trigger('click')
    await wrapper.get('textarea').setValue('Please fix Monday')
    await radio(wrapper, 'Approve').trigger('click')
    await confirmButton(wrapper).trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([['approve', '']])
  })

  it('moves the choice with the arrow keys', async () => {
    const wrapper = mountDecision()
    await radio(wrapper, 'Approve').trigger('keydown', { key: 'ArrowRight' })
    expect(radio(wrapper, 'Send back').attributes('aria-checked')).toBe('true')
    await radio(wrapper, 'Send back').trigger('keydown', { key: 'ArrowLeft' })
    expect(radio(wrapper, 'Approve').attributes('aria-checked')).toBe('true')
  })

  it('cancels, and holds still while busy', async () => {
    const wrapper = mountDecision()
    await wrapper.findAll('button').find((node) => node.text() === 'Cancel')!.trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)

    const busy = mountDecision({ busy: true })
    await radio(busy, 'Approve').trigger('click')
    expect(radio(busy, 'Approve').attributes('aria-checked')).toBe('false')
  })
})
