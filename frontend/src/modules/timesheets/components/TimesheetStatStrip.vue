<script setup lang="ts">
import { computed, type Component } from 'vue'
import { cn } from '@/lib/utils'

export interface StatStripItem {
  key: string
  label: string
  value: string | number
  hint?: string
  icon?: Component
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info'
}

/**
 * Compact figures in one divided strip (two across on a phone, where a long label wraps instead of being cut).
 *
 * With `selectable` each figure is a toggle button: pick one to filter by it (`select` gives its key), pick it again
 * to clear (`select` gives `null`). `selected` is the key that is on.
 */
const props = defineProps<{ items: StatStripItem[]; label: string; selectable?: boolean; selected?: string | null }>()
const emit = defineEmits<{ select: [key: string | null] }>()

const VALUE_TONES = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-amber-700 dark:text-warning',
  danger: 'text-destructive',
  info: 'text-info',
}
const ICON_TONES = {
  neutral: 'text-muted-foreground',
  success: 'text-success',
  warning: 'text-amber-600 dark:text-warning',
  danger: 'text-destructive',
  info: 'text-info',
}

/** Five figures sit in one row from `sm`; four wait for `lg`. An odd last figure fills its row on a phone. */
const gridClass = computed(() => cn('grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border shadow-soft', props.items.length === 5 ? 'sm:grid-cols-5' : 'lg:grid-cols-4'))
const cellClass = computed(() => cn('min-w-0 bg-card px-3 py-3 sm:px-4 sm:py-3.5', props.items.length % 2 === 1 && 'max-sm:last:col-span-2'))

const isOn = (key: string) => props.selectable && props.selected === key
const toggle = (key: string) => emit('select', props.selected === key ? null : key)
</script>

<template>
  <div v-if="selectable" role="group" :aria-label="label" :class="gridClass">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      :aria-pressed="isOn(item.key)"
      :class="
        cn(
          cellClass,
          'relative text-start transition-colors hover:bg-muted/50 focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none focus-visible:ring-inset',
          isOn(item.key) && 'bg-primary/5 ring-2 ring-primary ring-inset hover:bg-primary/5',
        )
      "
      @click="toggle(item.key)"
    >
      <span class="flex items-center gap-1.5 text-xs leading-tight font-medium text-muted-foreground sm:truncate" :title="item.label">
        <component :is="item.icon" v-if="item.icon" :class="cn('size-3.5 shrink-0', ICON_TONES[item.tone ?? 'neutral'])" aria-hidden="true" />
        {{ item.label }}
      </span>
      <span :class="cn('mt-1.5 block text-xl leading-none font-semibold tracking-tight tabular-nums sm:text-2xl', VALUE_TONES[item.tone ?? 'neutral'])">
        {{ item.value }}
      </span>
      <span v-if="item.hint" class="mt-1 block truncate text-[11px] text-muted-foreground" :title="item.hint">{{ item.hint }}</span>
    </button>
  </div>

  <dl v-else :class="gridClass" :aria-label="label">
    <div v-for="item in items" :key="item.key" :class="cellClass">
      <dt class="flex items-center gap-1.5 text-xs leading-tight font-medium text-muted-foreground sm:truncate" :title="item.label">
        <component :is="item.icon" v-if="item.icon" :class="cn('size-3.5 shrink-0', ICON_TONES[item.tone ?? 'neutral'])" aria-hidden="true" />
        {{ item.label }}
      </dt>
      <dd :class="cn('mt-1.5 text-xl leading-none font-semibold tracking-tight tabular-nums sm:text-2xl', VALUE_TONES[item.tone ?? 'neutral'])">
        {{ item.value }}
      </dd>
      <dd v-if="item.hint" class="mt-1 truncate text-[11px] text-muted-foreground" :title="item.hint">{{ item.hint }}</dd>
    </div>
  </dl>
</template>
