<script setup lang="ts">
import { CalendarOff, Home, LogIn, LogOut, Lock, PartyPopper } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { SelectField } from '@/components/forms'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { TodayState, WorkMode } from '../attendance.api'
import { STATUS_META, clockInZone, dayLabel, formatMinutes, timeInZone, workProgress } from '../utils'

/** Today at a glance: live clock, punch state, a progress bar toward a full day, and the Check in / Check out button. */
const props = defineProps<{ today: TodayState; busy: boolean }>()
const emit = defineEmits<{ 'punch-in': [workMode: WorkMode]; 'punch-out': [] }>()

const workMode = ref<WorkMode>('office')
const modeOptions = [
  { value: 'office', label: 'Office', icon: undefined },
  { value: 'remote', label: 'Remote', icon: Home },
]

/** Use the server's clock so a wrong device clock cannot show the wrong time or hours worked. */
const clockOffset = ref(0)
const now = ref(new Date(props.today.now))
let timer: ReturnType<typeof setInterval> | null = null

function syncClock() {
  clockOffset.value = new Date(props.today.now).getTime() - Date.now()
  now.value = new Date(Date.now() + clockOffset.value)
}

syncClock()

onMounted(() => {
  timer = setInterval(() => (now.value = new Date(Date.now() + clockOffset.value)), 1000)
})
onBeforeUnmount(() => timer && clearInterval(timer))

// Re-sync whenever fresh state arrives (after each punch).
watch(() => props.today.now, syncClock)

const record = computed(() => props.today.record)
const open = computed(() => props.today.openRecord)
const rules = computed(() => props.today.settings)

type PunchState = 'idle' | 'in' | 'done' | 'marked' | 'unclosed'
const state = computed<PunchState>(() => {
  if (props.today.punchedIn && open.value) return 'in'
  if (record.value?.checkInAt && record.value.checkOutAt) return 'done'
  if (record.value?.checkInAt) return 'unclosed'
  if (record.value?.status) return 'marked'
  return 'idle'
})

const workedMinutes = computed(() => {
  if (state.value === 'in' && open.value?.checkInAt) {
    return Math.max(0, Math.floor((now.value.getTime() - new Date(open.value.checkInAt).getTime()) / 60000))
  }
  return record.value?.workedMinutes ?? 0
})
const progress = computed(() => workProgress(workedMinutes.value, rules.value.fullDayMinutes))

const lateMinutes = computed(() => (state.value === 'in' ? open.value?.lateMinutes : record.value?.lateMinutes) ?? 0)
const closed = computed(() => props.today.periodClosed)

const stateText = computed(() => {
  switch (state.value) {
    case 'in':
      return `Checked in since ${timeInZone(open.value?.checkInAt, props.today.timeZone)}`
    case 'done':
      return `Done for today: ${timeInZone(record.value?.checkInAt, props.today.timeZone)} to ${timeInZone(record.value?.checkOutAt, props.today.timeZone)}`
    case 'unclosed':
      return `Checked in at ${timeInZone(record.value?.checkInAt, props.today.timeZone)} but never checked out`
    case 'marked':
      return `HR marked today as ${record.value?.status ? STATUS_META[record.value.status].label.toLowerCase() : 'recorded'}`
    default:
      return 'Not checked in yet'
  }
})
</script>

<template>
  <Card class="gap-4 p-4 sm:p-5">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0 space-y-1">
        <p class="text-xs font-medium text-muted-foreground">{{ dayLabel(today.date) }}</p>
        <p class="text-3xl leading-none font-semibold tracking-tight tabular-nums sm:text-4xl" aria-label="Current time">
          {{ clockInZone(now, today.timeZone) }}
        </p>
        <p class="text-xs text-muted-foreground">{{ today.timeZone }}</p>
      </div>

      <div class="flex min-w-0 flex-col gap-2 sm:items-end">
        <div v-if="state === 'idle'" class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SelectField v-model="workMode" :options="modeOptions" aria-label="Where are you working from?" class="pointer-coarse:h-10 sm:w-36" :disabled="busy || closed" />
          <Button size="lg" :loading="busy" :disabled="closed" @click="emit('punch-in', workMode)"><LogIn /> Check in</Button>
        </div>
        <Button v-else-if="state === 'in'" size="lg" variant="destructive" :loading="busy" :disabled="closed" @click="emit('punch-out')">
          <LogOut /> Check out
        </Button>
      </div>
    </div>

    <div class="space-y-2">
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm font-medium">{{ stateText }}</p>
        <Badge v-if="lateMinutes > 0" variant="warning" class="rounded-full">Late by {{ formatMinutes(lateMinutes) }}</Badge>
        <Badge v-if="state !== 'idle' && (record?.workMode ?? open?.workMode) === 'remote'" variant="secondary" class="rounded-full"><Home /> Remote</Badge>
        <Badge v-if="closed" variant="secondary" class="rounded-full"><Lock /> Month closed</Badge>
      </div>

      <template v-if="state === 'in' || state === 'done' || state === 'unclosed'">
        <Progress :model-value="progress.percent" class="h-2 rounded-full" :aria-label="`${progress.percent}% of a full day`" />
        <p class="text-xs text-muted-foreground tabular-nums">
          {{ formatMinutes(workedMinutes) }} worked
          <template v-if="progress.reached"> · full day reached</template>
          <template v-else> · {{ formatMinutes(progress.leftMinutes) }} left of {{ formatMinutes(rules.fullDayMinutes) }}</template>
        </p>
      </template>
    </div>

    <div v-if="today.holiday || today.weeklyOff || closed || state === 'unclosed'" class="space-y-1.5 border-t pt-3 text-[13px] text-muted-foreground">
      <p v-if="today.holiday" class="flex items-center gap-2"><PartyPopper class="size-4 shrink-0 text-violet-500" /> Today is a holiday: {{ today.holiday.name }}{{ today.holiday.isOptional ? ' (optional, so it is still a working day)' : '' }}.</p>
      <p v-if="today.weeklyOff" class="flex items-center gap-2"><CalendarOff class="size-4 shrink-0" /> Today is your weekly off.</p>
      <p v-if="closed" class="flex items-center gap-2"><Lock class="size-4 shrink-0" /> HR has closed this month, so you cannot check in or out. Ask HR to reopen it if something is wrong.</p>
      <p v-if="state === 'unclosed'">You can ask for a correction from the calendar below.</p>
    </div>
  </Card>
</template>
