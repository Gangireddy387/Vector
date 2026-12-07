<script setup lang="ts">
import type { Component } from 'vue'
import { cn } from '@/lib/utils'

/** Where the week stands: a tinted banner with an icon, a title, a few words and optional actions. */
withDefaults(
  defineProps<{
    tone?: 'info' | 'success' | 'warning' | 'danger'
    icon?: Component
    title: string
    /** Alerts (overdue) are announced at once; the rest are polite status messages. */
    urgent?: boolean
  }>(),
  { tone: 'info' },
)

const TONES = {
  info: { box: 'bg-info/10 ring-info/25', icon: 'text-info', title: 'text-info' },
  success: { box: 'bg-success/10 ring-success/25', icon: 'text-success', title: 'text-success' },
  warning: {
    box: 'bg-warning/12 ring-warning/35',
    icon: 'text-amber-600 dark:text-warning',
    title: 'text-amber-700 dark:text-warning',
  },
  danger: { box: 'bg-destructive/10 ring-destructive/25', icon: 'text-destructive', title: 'text-destructive' },
}
</script>

<template>
  <div
    :class="cn('flex flex-wrap items-start gap-x-3 gap-y-2.5 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset sm:px-4', TONES[tone].box)"
    :role="urgent ? 'alert' : 'status'"
  >
    <component :is="icon" v-if="icon" :class="cn('mt-0.5 size-[18px] shrink-0', TONES[tone].icon)" aria-hidden="true" />
    <div class="min-w-0 flex-1 basis-48 space-y-0.5">
      <p :class="cn('font-semibold', TONES[tone].title)">{{ title }}</p>
      <div class="text-[13px] text-foreground/80">
        <slot />
      </div>
    </div>
    <!-- On a phone the action takes the full width under the text -->
    <div v-if="$slots.actions" class="shrink-0 max-sm:w-full max-sm:*:w-full max-sm:*:pointer-coarse:h-10">
      <slot name="actions" />
    </div>
  </div>
</template>