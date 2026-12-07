<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'
import { computed, nextTick, ref, useId } from 'vue'

export interface SuggestOption {
  id: string
  label: string
  /** Small text at the end of the option (e.g. where the suggestion comes from). */
  meta?: string
}

/**
 * A text input with a list of suggestions under it (an editable combobox): typing filters the list, ArrowUp/ArrowDown
 * move through it, Enter picks, Escape or a click elsewhere closes it. Typing anything is always allowed; picking an
 * option only fires `select` (the text itself is updated through `update:modelValue`). Extra attributes such as `class`
 * land on the surrounding field, so the caller decides how the field looks; the `leading` slot sits before the input.
 *
 * The list opens below the field, or above it when there is more room there (near the bottom of the screen, or when
 * the sticky save bar / mobile tab bar would cover it), and never grows taller than the room it has.
 */
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SuggestOption[]
    label: string
    placeholder?: string
    maxlength?: number
    disabled?: boolean
    invalid?: boolean
    inputClass?: string
    /** Most suggestions shown at once. */
    limit?: number
  }>(),
  { limit: 8 },
)
const emit = defineEmits<{ 'update:modelValue': [value: string]; select: [option: SuggestOption] }>()

/** The tallest the list gets (Tailwind `max-h-56`). */
const MAX_LIST = 224
/** Room kept free above (top bar) and below (screen edge) the list. */
const EDGE = 12
const TOP_BAR = 56

const root = ref<HTMLElement | null>(null)
const open = ref(false)
const active = ref(-1)
const listId = useId()
const above = ref(false)
const maxHeight = ref(MAX_LIST)

const shown = computed(() => {
  const query = props.modelValue.trim().toLowerCase()
  return props.options
    .filter((option) => option.label.toLowerCase() !== query && (!query || option.label.toLowerCase().includes(query)))
    .slice(0, props.limit)
})
const visible = computed(() => open.value && shown.value.length > 0)
const optionId = (index: number) => `${listId}-option-${index}`

/** The highest point of anything fixed or sticky at the bottom of the screen that could cover the list. */
function coveredFrom(viewportHeight: number) {
  let top = viewportHeight
  for (const element of document.querySelectorAll('[data-bottom-bar], nav[aria-label="Primary"]')) {
    const rect = element.getBoundingClientRect()
    if (rect.height > 0 && rect.top < top && rect.bottom > 0) top = rect.top
  }
  return top
}

/** Opens the list on the side with more room and limits its height to that room. */
function place() {
  const field = root.value
  if (!field) return
  const rect = field.getBoundingClientRect()
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const below = coveredFrom(viewportHeight) - rect.bottom - EDGE
  const room = rect.top - TOP_BAR - EDGE
  const wanted = Math.min(MAX_LIST, shown.value.length * 40 + 8)
  above.value = below < wanted && room > below
  maxHeight.value = Math.max(96, Math.min(MAX_LIST, above.value ? room : below))
}

function show() {
  open.value = true
  void nextTick(place)
}

function close() {
  open.value = false
  active.value = -1
}

function pick(option: SuggestOption) {
  emit('select', option)
  close()
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
  show()
  active.value = -1
}

function onKeydown(event: KeyboardEvent) {
  const count = shown.value.length
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!count) return
    event.preventDefault()
    if (!open.value) {
      show()
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : -1
    active.value = active.value === -1 ? (step === 1 ? 0 : count - 1) : (active.value + step + count) % count
  } else if (event.key === 'Enter') {
    const option = visible.value ? shown.value[active.value] : undefined
    if (option) {
      event.preventDefault()
      pick(option)
    }
  } else if (event.key === 'Escape') {
    if (visible.value) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  } else if (event.key === 'Tab') {
    close()
  }
}

function onFocusout(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) close()
}

onClickOutside(root, close)
</script>

<template>
  <div ref="root" v-bind="$attrs" class="relative flex min-w-0 items-center" @focusout="onFocusout">
    <slot name="leading" />
    <input
      :value="modelValue"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-expanded="visible"
      :aria-controls="listId"
      :aria-activedescendant="visible && active >= 0 ? optionId(active) : undefined"
      :aria-label="label"
      :aria-invalid="invalid ? 'true' : undefined"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      :class="[
        'min-w-0 flex-1 truncate bg-transparent text-base outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed md:text-[13px]',
        inputClass,
      ]"
      :title="modelValue || undefined"
      @focus="show"
      @input="onInput"
      @keydown="onKeydown"
    />
    <ul
      v-if="visible"
      :id="listId"
      role="listbox"
      :aria-label="`${label} suggestions`"
      :class="[
        'absolute inset-x-0 z-30 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover py-1 text-popover-foreground shadow-elevated',
        above ? 'bottom-full mb-1' : 'top-full mt-1',
      ]"
      :style="{ maxHeight: `${maxHeight}px` }"
    >
      <li
        v-for="(option, index) in shown"
        :id="optionId(index)"
        :key="option.id"
        role="option"
        :aria-selected="active === index"
        :class="[
          'flex min-h-9 cursor-pointer items-center gap-2 px-2.5 py-1.5 text-[13px] pointer-coarse:min-h-11',
          active === index ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
        ]"
        @mousedown.prevent="pick(option)"
        @mousemove="active = index"
      >
        <slot name="option" :option="option">
          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        </slot>
        <span v-if="option.meta" class="shrink-0 text-[11px] text-muted-foreground">{{ option.meta }}</span>
      </li>
    </ul>
  </div>
</template>
