<script setup lang="ts">
import {
  AlarmClockOff,
  CalendarCheck,
  CalendarMinus,
  CalendarX,
  CircleSlash,
  Clock,
  Home,
  Hourglass,
  Palmtree,
  Timer,
  Wallet,
  Wrench,
} from 'lucide-vue-next'
import { computed } from 'vue'
import type { MonthSummary } from '../attendance.api'
import { formatDays, minutesToHours } from '../utils'

const props = defineProps<{ summary: MonthSummary }>()

const kpis = computed(() => {
  const s = props.summary
  return [
    {
      label: 'Payable days',
      value: formatDays(s.payableDays),
      hint: `of ${s.employedDays} employed days`,
      icon: Wallet,
      iconTone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
      valueTone: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'Hours worked',
      value: `${minutesToHours(s.workedMinutes)} h`,
      hint: s.overtimeMinutes > 0 ? `+${minutesToHours(s.overtimeMinutes)} h overtime` : 'Logged this month',
      icon: Clock,
      iconTone: 'bg-primary/10 text-primary',
      valueTone: 'text-foreground',
    },
    {
      label: 'Present days',
      value: s.present,
      hint: s.halfDay > 0 ? `${s.halfDay} half ${s.halfDay === 1 ? 'day' : 'days'}` : 'Full days logged',
      icon: CalendarCheck,
      iconTone: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
      valueTone: 'text-foreground',
    },
    {
      label: 'LOP days',
      value: formatDays(s.lopDays),
      hint: s.lopDays > 0 ? 'Loss of pay' : 'No loss of pay',
      icon: Hourglass,
      iconTone: s.lopDays > 0 ? 'bg-destructive/12 text-destructive' : 'bg-muted text-muted-foreground',
      valueTone: s.lopDays > 0 ? 'text-destructive' : 'text-foreground',
    },
  ]
})

const details = computed(() => {
  const s = props.summary
  const items = [
    { label: 'Late', value: s.late, icon: AlarmClockOff, activeTone: 'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300' },
    { label: 'From home', value: s.remote, icon: Home, activeTone: 'bg-primary/10 text-primary ring-primary/20' },
    { label: 'Half days', value: s.halfDay, icon: CalendarMinus, activeTone: 'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300' },
    { label: 'Absent', value: s.absent, icon: CalendarX, activeTone: 'bg-destructive/12 text-destructive ring-destructive/25' },
    { label: 'Missed punches', value: s.missedPunch, icon: Wrench, activeTone: 'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300' },
    { label: 'Paid leave', value: s.leave, icon: Palmtree, activeTone: 'bg-sky-500/12 text-sky-700 ring-sky-500/25 dark:text-sky-300' },
    { label: 'Unpaid leave', value: s.unpaidLeave, icon: CircleSlash, activeTone: 'bg-destructive/12 text-destructive ring-destructive/25' },
  ]
  if (s.overtimeMinutes > 0) {
    items.unshift({
      label: 'Overtime',
      value: `${minutesToHours(s.overtimeMinutes)} h` as unknown as number,
      icon: Timer,
      activeTone: 'bg-sky-500/12 text-sky-700 ring-sky-500/25 dark:text-sky-300',
    })
  }
  return items
})
</script>

<template>
  <div class="@container space-y-2.5">
    <!-- Primary 4-tile KPI strip -->
    <dl class="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border/70 bg-border/60 shadow-soft @2xl:grid-cols-4">
      <div v-for="kpi in kpis" :key="kpi.label" class="flex items-start justify-between gap-2 bg-card px-3.5 py-3 sm:px-4 sm:py-3.5">
        <div class="min-w-0">
          <dt class="truncate text-xs font-medium text-muted-foreground">{{ kpi.label }}</dt>
          <dd :class="['mt-1 text-xl leading-none font-bold tracking-tight tabular-nums sm:text-2xl', kpi.valueTone]">
            {{ kpi.value }}
          </dd>
          <p class="mt-1 truncate text-[11px] text-muted-foreground">{{ kpi.hint }}</p>
        </div>
        <span :class="['flex size-8 shrink-0 items-center justify-center rounded-lg', kpi.iconTone]" aria-hidden="true">
          <component :is="kpi.icon" class="size-4" />
        </span>
      </div>
    </dl>

    <!-- Secondary breakdown pills -->
    <ul class="flex flex-wrap items-center gap-1.5" aria-label="Additional attendance counts">
      <li
        v-for="item in details"
        :key="item.label"
        :class="[
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
          Number(item.value) > 0 || typeof item.value === 'string'
            ? item.activeTone
            : 'bg-card text-muted-foreground ring-border/70',
        ]"
      >
        <component :is="item.icon" class="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
        <span>{{ item.label }}</span>
        <span class="font-semibold tabular-nums">{{ item.value }}</span>
      </li>
    </ul>
  </div>
</template>
