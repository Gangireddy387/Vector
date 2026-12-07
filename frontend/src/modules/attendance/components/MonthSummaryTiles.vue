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
import StatCard from '@/components/common/StatCard.vue'
import type { MonthSummary } from '../attendance.api'
import { formatDays, minutesToHours } from '../utils'

const props = defineProps<{ summary: MonthSummary }>()

type Tone = 'default' | 'danger' | 'warning' | 'success' | 'info'

const tiles = computed(() => {
  const s = props.summary
  const list: { label: string; value: string | number; icon: typeof Clock; tone: Tone; hint?: string }[] = [
    { label: 'Present', value: s.present, icon: CalendarCheck, tone: 'success' },
    { label: 'Half days', value: s.halfDay, icon: CalendarMinus, tone: 'warning' },
    { label: 'Absent', value: s.absent, icon: CalendarX, tone: s.absent ? 'danger' : 'default' },
    { label: 'Missed punches', value: s.missedPunch, icon: Wrench, tone: s.missedPunch ? 'warning' : 'default' },
    { label: 'Late', value: s.late, icon: AlarmClockOff, tone: s.late ? 'warning' : 'default' },
    { label: 'Paid leave', value: s.leave, icon: Palmtree, tone: 'info' },
    { label: 'Unpaid leave', value: s.unpaidLeave, icon: CircleSlash, tone: s.unpaidLeave ? 'danger' : 'default' },
    { label: 'From home', value: s.remote, icon: Home, tone: 'default' },
    { label: 'Hours worked', value: `${minutesToHours(s.workedMinutes)} h`, icon: Clock, tone: 'default' },
  ]
  if (s.overtimeMinutes > 0) list.push({ label: 'Overtime', value: `${minutesToHours(s.overtimeMinutes)} h`, icon: Timer, tone: 'info' })
  list.push(
    { label: 'Payable days', value: formatDays(s.payableDays), icon: Wallet, tone: 'success', hint: `of ${s.employedDays} days` },
    { label: 'LOP days', value: formatDays(s.lopDays), icon: Hourglass, tone: s.lopDays ? 'danger' : 'default', hint: 'Loss of pay' },
  )
  return list
})
</script>

<template>
  <!-- Columns follow the width of the space the tiles sit in (page or dialog), not the screen, so a narrow dialog on a big screen stays readable. -->
  <div class="@container">
    <div class="grid grid-cols-2 gap-2 @md:grid-cols-3 @md:gap-3 @2xl:grid-cols-4 @4xl:grid-cols-6">
      <StatCard v-for="tile in tiles" :key="tile.label" variant="card" :label="tile.label" :value="tile.value" :icon="tile.icon" :tone="tile.tone" :hint="tile.hint" />
    </div>
  </div>
</template>
