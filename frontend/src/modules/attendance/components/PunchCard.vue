<script setup lang="ts">
import { Building2, CalendarOff, CheckCircle2, Clock, Flag, Home, Hourglass, Lock, LogIn, LogOut, PartyPopper, Timer, AlarmClock, Send } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { TodayState, WorkMode } from '../attendance.api'
import { STATUS_META, clockInZone, dayLabel, formatMinutes, timeInZone, workProgress } from '../utils'

/** Today at a glance: circular shift progress ring, live ticking timer, shift details, and Check in / Check out. */
const props = defineProps<{ today: TodayState; busy: boolean; savingReason?: boolean }>()
const emit = defineEmits<{ 'punch-in': [workMode: WorkMode]; 'punch-out': []; 'late-reason': [reason: string] }>()

const workMode = ref<WorkMode>('office')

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

const workedSeconds = computed(() => {
  if (state.value === 'in' && open.value?.checkInAt) {
    return Math.max(0, Math.floor((now.value.getTime() - new Date(open.value.checkInAt).getTime()) / 1000))
  }
  return (record.value?.workedMinutes ?? 0) * 60
})
const workedMinutes = computed(() => Math.floor(workedSeconds.value / 60))
const progress = computed(() => workProgress(workedMinutes.value, rules.value.fullDayMinutes))

const liveTimer = computed(() => {
  const total = workedSeconds.value
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
})

const expectedOut = computed(() => {
  const start = state.value === 'in' ? open.value?.checkInAt : record.value?.checkInAt
  if (!start) return null
  const target = new Date(new Date(start).getTime() + rules.value.fullDayMinutes * 60000)
  return timeInZone(target.toISOString(), props.today.timeZone)
})

const activeMode = computed<WorkMode>(() => record.value?.workMode ?? open.value?.workMode ?? workMode.value)
const lateMinutes = computed(() => (state.value === 'in' ? open.value?.lateMinutes : record.value?.lateMinutes) ?? 0)
const closed = computed(() => props.today.periodClosed)

/** Late with no reason yet: the person is asked right here, and the prompt stays until they answer. */
const lateRecord = computed(() => (state.value === 'in' ? open.value : record.value))
const lateReason = computed(() => lateRecord.value?.lateReason ?? null)
const needsLateReason = computed(
  () => lateMinutes.value > 0 && !lateReason.value && (state.value === 'in' || state.value === 'done' || state.value === 'unclosed'),
)
const LATE_REASONS = ['Traffic', 'Public transport delay', 'Personal appointment', 'Family emergency', 'Health', 'Other']
const lateDraft = ref('')
const lateTooShort = computed(() => lateDraft.value.trim().length < 5)
function sendLateReason() {
  if (lateTooShort.value || props.savingReason) return
  emit('late-reason', lateDraft.value.trim())
}

/** SVG ring geometry (r = 38, circumference ≈ 238.76). */
const RING_R = 38
const RING_C = 2 * Math.PI * RING_R
const ringOffset = computed(() => RING_C * (1 - Math.min(100, Math.max(0, progress.value.percent)) / 100))

const ringStroke = computed(() => {
  if (state.value === 'done' || progress.value.reached) return 'stroke-emerald-500'
  if (state.value === 'in') return 'stroke-primary'
  return 'stroke-muted-foreground/30'
})

const statusSummary = computed(() => {
  switch (state.value) {
    case 'in':
      return `Checked in since ${timeInZone(open.value?.checkInAt, props.today.timeZone)}`
    case 'done':
      return `Completed ${timeInZone(record.value?.checkInAt, props.today.timeZone)} – ${timeInZone(record.value?.checkOutAt, props.today.timeZone)}`
    case 'unclosed':
      return `Checked in at ${timeInZone(record.value?.checkInAt, props.today.timeZone)} (missed check-out)`
    case 'marked':
      return record.value?.source === 'leave'
        ? `You are on ${record.value?.status === 'unpaid_leave' ? 'unpaid leave' : 'leave'} today`
        : `HR marked today as ${record.value?.status ? STATUS_META[record.value.status].label.toLowerCase() : 'recorded'}`
    default:
      return `Shift starts at ${rules.value.shiftStart} · ${formatMinutes(rules.value.fullDayMinutes)} goal`
  }
})
</script>

<template>
  <section
    aria-label="Today's attendance"
    class="relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft"
  >
    <!-- Soft ambient top-left glow -->
    <div
      :class="[
        'pointer-events-none absolute -top-24 -left-24 size-64 rounded-full blur-3xl',
        state === 'done' ? 'bg-emerald-500/12' : state === 'in' ? 'bg-primary/14' : 'bg-primary/8',
      ]"
      aria-hidden="true"
    />

    <div class="relative flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-center lg:gap-6">
      <!-- Left: Circular progress ring + live clock -->
      <div class="flex items-center gap-4">
        <div class="relative flex size-22 shrink-0 items-center justify-center sm:size-24">
          <svg class="size-full -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
            <circle cx="44" cy="44" :r="RING_R" fill="none" stroke-width="6" class="stroke-muted/70" />
            <circle
              cx="44"
              cy="44"
              :r="RING_R"
              fill="none"
              stroke-width="6"
              stroke-linecap="round"
              :class="['transition-[stroke-dashoffset] duration-700', ringStroke]"
              :stroke-dasharray="RING_C"
              :stroke-dashoffset="ringOffset"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="text-sm leading-none font-bold tracking-tight tabular-nums sm:text-[15px]" aria-label="Time worked today">
              {{ state === 'in' || state === 'done' ? liveTimer : `${progress.percent}%` }}
            </span>
            <span class="mt-1 text-[10px] font-medium text-muted-foreground">
              {{ state === 'in' ? `${progress.percent}% done` : state === 'done' ? 'Done' : 'Ready' }}
            </span>
          </div>
        </div>

        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-if="state === 'in'"
              class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <span class="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
              On shift
            </span>
            <span
              v-else-if="state === 'done'"
              class="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <CheckCircle2 class="size-3" /> Completed
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
            >
              <Clock class="size-3" /> Not checked in
            </span>
            <Badge v-if="lateMinutes > 0" variant="warning" class="rounded-full">Late {{ formatMinutes(lateMinutes) }}</Badge>
            <span
              v-if="lateMinutes > 0 && lateReason"
              class="inline-flex items-center gap-1 text-[11px] font-medium"
              :class="lateRecord?.lateReasonStatus === 'approved' ? 'text-emerald-700 dark:text-emerald-300' : lateRecord?.lateReasonStatus === 'rejected' ? 'text-destructive' : 'text-amber-700 dark:text-amber-300'"
              :title="lateReason"
            >
              <CheckCircle2 class="size-3" />
              {{
                lateRecord?.lateReasonStatus === 'approved'
                  ? 'Approved · added to timesheet'
                  : lateRecord?.lateReasonStatus === 'rejected'
                    ? 'Late reason rejected'
                    : 'Pending HR approval'
              }}
            </span>
            <Badge v-if="closed" variant="secondary" class="rounded-full"><Lock class="size-3" /> Closed</Badge>
          </div>

          <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <p class="text-2xl leading-none font-bold tracking-tight tabular-nums sm:text-3xl" aria-label="Current time">
              {{ clockInZone(now, today.timeZone) }}
            </p>
            <span class="text-xs text-muted-foreground">{{ today.timeZone }}</span>
          </div>
          <p class="text-xs text-muted-foreground">{{ dayLabel(today.date) }} · {{ statusSummary }}</p>
        </div>
      </div>

      <!-- Center: Balanced shift detail tiles -->
      <div class="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5">
          <div class="flex items-center justify-between gap-1">
            <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Check in</p>
            <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" aria-hidden="true">
              <LogIn class="size-3.5" />
            </span>
          </div>
          <p class="mt-1 text-sm leading-none font-semibold tabular-nums">
            {{ (open ?? record)?.checkInAt ? timeInZone((open ?? record)?.checkInAt, today.timeZone) : '—' }}
          </p>
          <p class="mt-1 text-[11px] text-muted-foreground">Shift {{ rules.shiftStart }}</p>
        </div>

        <div class="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5">
          <div class="flex items-center justify-between gap-1">
            <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
              {{ state === 'done' ? 'Check out' : 'Full day at' }}
            </p>
            <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-sky-500/12 text-sky-600 dark:text-sky-400" aria-hidden="true">
              <LogOut v-if="state === 'done'" class="size-3.5" />
              <Flag v-else class="size-3.5" />
            </span>
          </div>
          <p class="mt-1 text-sm leading-none font-semibold tabular-nums">
            {{ state === 'done' ? timeInZone(record?.checkOutAt, today.timeZone) : expectedOut ?? '—' }}
          </p>
          <p class="mt-1 text-[11px] text-muted-foreground">{{ formatMinutes(rules.fullDayMinutes) }} goal</p>
        </div>

        <div class="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5">
          <div class="flex items-center justify-between gap-1">
            <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Remaining</p>
            <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400" aria-hidden="true">
              <Hourglass class="size-3.5" />
            </span>
          </div>
          <p class="mt-1 text-sm leading-none font-semibold tabular-nums" :class="progress.reached && 'text-emerald-600 dark:text-emerald-400'">
            {{ state === 'in' || state === 'done' ? (progress.reached ? 'Goal met' : formatMinutes(progress.leftMinutes)) : formatMinutes(rules.fullDayMinutes) }}
          </p>
          <p class="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
            <Timer class="size-3" aria-hidden="true" /> {{ formatMinutes(workedMinutes) }} logged
          </p>
        </div>

        <div class="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5">
          <div class="flex items-center justify-between gap-1">
            <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Work mode</p>
            <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary" aria-hidden="true">
              <Home v-if="activeMode === 'remote'" class="size-3.5" />
              <Building2 v-else class="size-3.5" />
            </span>
          </div>
          <p class="mt-1 text-sm leading-none font-semibold">
            {{ activeMode === 'remote' ? 'Remote' : 'Office' }}
          </p>
          <p class="mt-1 text-[11px] text-muted-foreground">{{ state === 'in' ? 'Active' : state === 'done' ? 'Recorded' : 'Selected' }}</p>
        </div>
      </div>

      <!-- Right: Check in / Check out CTA -->
      <div class="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
        <template v-if="state === 'idle'">
          <div class="inline-flex rounded-lg border border-border bg-muted/60 p-0.5" role="group" aria-label="Work mode">
            <button
              type="button"
              class="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors pointer-coarse:h-9"
              :class="workMode === 'office' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'"
              :disabled="busy || closed"
              @click="workMode = 'office'"
            >
              <Building2 class="size-3.5" /> Office
            </button>
            <button
              type="button"
              class="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors pointer-coarse:h-9"
              :class="workMode === 'remote' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'"
              :disabled="busy || closed"
              @click="workMode = 'remote'"
            >
              <Home class="size-3.5" /> Remote
            </button>
          </div>
          <Button size="lg" class="min-w-36 shadow-glow" :loading="busy" :disabled="closed" @click="emit('punch-in', workMode)">
            <LogIn /> Check in
          </Button>
        </template>
        <Button
          v-else-if="state === 'in'"
          size="lg"
          variant="destructive"
          class="min-w-36 shadow-glow"
          :loading="busy"
          :disabled="closed"
          @click="emit('punch-out')"
        >
          <LogOut /> Check out
        </Button>
      </div>
    </div>

    <!-- Late with no reason: ask now, while it is fresh, so it does not get missed -->
    <div
      v-if="needsLateReason"
      class="relative border-t border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 sm:px-5"
      role="region"
      aria-labelledby="late-reason-title"
    >
      <div class="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div class="flex min-w-0 items-start gap-2.5 lg:w-72 lg:shrink-0">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300" aria-hidden="true">
            <AlarmClock class="size-4" />
          </span>
          <div class="min-w-0">
            <p id="late-reason-title" class="text-sm font-semibold text-amber-800 dark:text-amber-200">
              You checked in {{ formatMinutes(lateMinutes) }} late today
            </p>
            <p class="text-xs text-amber-800/80 dark:text-amber-200/80">Add a reason now. Your lead and HR will see it with your attendance.</p>
          </div>
        </div>

        <div class="min-w-0 flex-1 space-y-2">
          <div class="flex flex-wrap gap-1.5" role="group" aria-label="Quick reasons">
            <button
              v-for="reason in LATE_REASONS"
              :key="reason"
              type="button"
              class="rounded-full border border-amber-500/30 bg-card px-2.5 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/10 pointer-coarse:min-h-9 dark:text-amber-200"
              :class="lateDraft === reason && 'bg-amber-500/15 ring-1 ring-amber-500/40'"
              :disabled="savingReason"
              @click="lateDraft = reason"
            >
              {{ reason }}
            </button>
          </div>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
            <textarea
              id="late-reason-input"
              v-model="lateDraft"
              aria-label="Reason for being late"
              rows="2"
              maxlength="500"
              placeholder="Tell us briefly, e.g. the metro was delayed by 30 minutes"
              class="min-h-16 w-full flex-1 resize-none rounded-lg border border-amber-500/30 bg-card px-3 py-2 text-sm shadow-soft outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-amber-500/25 pointer-coarse:text-base"
              @keydown.enter.exact.prevent="sendLateReason"
            />
        <Button size="default" class="shrink-0 bg-amber-600 text-white shadow-soft hover:bg-amber-600/90 pointer-coarse:h-10" :loading="savingReason" :disabled="lateTooShort || savingReason" @click="sendLateReason">
              <Send /> Send reason
            </Button>
          </div>
          <p v-if="lateDraft.length && lateTooShort" class="text-[11px] text-amber-800/80 dark:text-amber-200/80">At least 5 characters.</p>
        </div>
      </div>
    </div>

    <!-- Bottom notices (holiday, weekly off, closed month, missed check-out) -->
    <div v-if="today.holiday || today.weeklyOff || closed || state === 'unclosed'" class="space-y-1 border-t border-border/60 bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
      <p v-if="today.holiday" class="flex items-center gap-2"><PartyPopper class="size-3.5 shrink-0 text-violet-500" /> Today is a holiday: {{ today.holiday.name }}{{ today.holiday.isOptional ? ' (optional — still a working day)' : '' }}.</p>
      <p v-if="today.weeklyOff" class="flex items-center gap-2"><CalendarOff class="size-3.5 shrink-0" /> Today is your weekly off.</p>
      <p v-if="closed" class="flex items-center gap-2"><Lock class="size-3.5 shrink-0" /> HR has closed this month, so you cannot check in or out.</p>
      <p v-if="state === 'unclosed'">You can ask for a correction from the calendar below.</p>
    </div>

    <!-- Flush bottom progress bar -->
    <div v-if="state === 'in' || state === 'done' || state === 'unclosed'" class="h-1 w-full bg-muted/70" aria-hidden="true">
      <div
        :class="['h-full transition-[width] duration-700', state === 'done' || progress.reached ? 'bg-emerald-500' : 'bg-primary']"
        :style="{ width: `${progress.percent}%` }"
      />
    </div>
  </section>
</template>
