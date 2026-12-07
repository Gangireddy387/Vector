import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SuggestInput from './SuggestInput.vue'

const options = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Alphabet' },
]

const mountInput = (modelValue = '') => mount(SuggestInput, { props: { modelValue, options, label: 'Pick' }, attachTo: document.body })

describe('SuggestInput', () => {
  it('opens on focus and filters while typing', async () => {
    const wrapper = mountInput()
    const input = wrapper.get('input')
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('focus')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(3)
    expect(input.attributes('aria-expanded')).toBe('true')
    await wrapper.setProps({ modelValue: 'alph' })
    expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toEqual(['Alpha', 'Alphabet'])
    wrapper.unmount()
  })

  it('does not suggest what is already typed in full', async () => {
    const wrapper = mountInput('beta')
    await wrapper.get('input').trigger('focus')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves with the arrow keys and picks with Enter', async () => {
    const wrapper = mountInput()
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[1]!.attributes('id'))
    expect(wrapper.findAll('[role="option"]')[1]!.attributes('aria-selected')).toBe('true')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')?.[0]).toEqual([options[1]])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('wraps upwards from nothing to the last option', async () => {
    const wrapper = mountInput()
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowUp' })
    expect(wrapper.findAll('[role="option"]')[2]!.attributes('aria-selected')).toBe('true')
    wrapper.unmount()
  })

  it('leaves Enter alone when nothing is highlighted', async () => {
    const wrapper = mountInput()
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')).toBeUndefined()
    wrapper.unmount()
  })

  it('closes on Escape and on a click elsewhere', async () => {
    const wrapper = mountInput()
    const input = wrapper.get('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    await input.trigger('focus')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('reports typing and picks with the mouse', async () => {
    const wrapper = mountInput()
    await wrapper.get('input').setValue('be')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['be'])
    await wrapper.setProps({ modelValue: 'be' })
    await wrapper.get('[role="option"]').trigger('mousedown')
    expect(wrapper.emitted('select')?.[0]).toEqual([options[1]])
    wrapper.unmount()
  })
})
