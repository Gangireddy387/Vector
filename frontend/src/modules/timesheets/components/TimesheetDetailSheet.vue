<script setup lang="ts">
import { isAxiosError } from 'axios'
import { CheckCircle2, Clock, Fingerprint, Hourglass, Info, ListChecks, Target, Undo2, UserRound } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useDevice } from '@/composables/useDevice'
import { formatDateTime, timeAgo } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { useAuthStore } from '@/modules/auth/auth.store'
import { canReviewSheet, formatHoursMinutes, formatWeekRange, hoursNotes, waitingInfo } from '../timesheet-format'
import { draftsByDay, reviewDays, weekState } from '../timesheet-grid'
import { type TimesheetDetail, timesheetsApi } from '../timesheets.api'
import TimesheetBanner from './TimesheetBanner.vue'
import TimesheetDaySection from './TimesheetDaySection.vue'
import TimesheetDecision, { type Decision } from './TimesheetDecision.vue'
import TimesheetStatStrip, { type StatStripItem } from './TimesheetStatStrip.vue'
import TimesheetStatusBadge from './TimesheetStatusBadge.vue'

/**
 * A submitted (or reviewed) timesheet, opened by someone who reviews it: who and which week, the figures, the whole
 * week read-only day by day, the person's note, and, for a sheet this person may review, the decision.
 */
const props = defineProps<{ timesheetId: string | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()

const auth = useAuthStore()
const { isPhone } = useDevice()

const detail = ref<TimesheetDetail | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
const busy = ref(false)
let requestId = 0

/** Submitted, and not your own: nobody reviews themselves. */
const canReview = computed(() => Boolean(detail.value) && canReviewSheet(detail.value!, auth.user?.id))
const isOwn = computed(() => Boolean(detail.value) && detail.value!.userId === auth.user?.id)
const name = computed(() => detail.value?.user?.name ?? 'the employee')

const days = computed(() => (detail.value ? reviewDays(detail.value) : []))
const groups = computed(() => draftsByDay(detail.value?.entries ?? []))
const expected = computed(() => detail.value?.expectedMinutes ?? days.value.reduce((sum, day) => sum + day.expectedMinutes, 0))
const punched = computed(() => detail.value?.punchedMinutes ?? detail.value?.punchedByDay.reduce((sum, minutes) => sum + minutes, 0) ?? 0)
const total = computed(() => detail.value?.totalMinutes ?? 0)
const workingDays = computed(() => days.value.filter((day) => day.kind === 'working').length)
const notes = computed(() => hoursNotes({ total: total.value, punched: punched.value, expected: expected.value }))
const waiting = computed(() => (detail.value?.status === 'submitted' ? waitingInfo(detail.value.submittedAt) : null))

const strip = computed<StatStripItem[]>(() => [
  {
    key: 'total',
    label: 'Total hours',
    value: formatHoursMinutes(total.value),
    icon: Clock,
    tone: weekState(total.value, expected.value, days.value.length > 0 && days.value.every((day) => !day.future)),
    hint: expected.value ? `of ${formatHoursMinutes(expected.value)} expected` : undefined,
  },
  {
    key: 'expected',
    label: 'Expected',
    value: expected.value ? formatHoursMinutes(expected.value) : '–',
    icon: Target,
    hint: workingDays.value ? `${workingDays.value} working ${workingDays.value === 1 ? 'day' : 'days'}` : undefined,
  },
  { key: 'punched', label: 'Punched', value: formatHoursMinutes(punched.value), icon: Fingerprint, hint: 'From attendance' },
  { key: 'activities', label: 'Activities', value: detail.value?.entries.length ?? 0, icon: ListChecks },
])

/** What an earlier review said, for a sheet that was sent back (now or before it was submitted again) or approved. */
const reviewed = computed(() => {
  const sheet = detail.value
  if (!sheet || !sheet.reviewedAt) return null
  const by = sheet.reviewedBy?.name
  if (sheet.status === 'approved') return { tone: 'success' as const, icon: CheckCircle2, title: 'Approved', by }
  if (sheet.status === 'rejected') return { tone: 'warning' as const, icon: Undo2, title: 'Sent back for changes', by }
  return sheet.reviewNote ? { tone: 'warning' as const, icon: Undo2, title: 'Sent back earlier', by } : null
})

async function load() {
  const id = props.timesheetId
  const token = (requestId += 1)
  detail.value = null
  loadError.value = null
  busy.value = false
  if (!id) return
  loading.value = true
  try {
    const result = await timesheetsApi.get(id)
    if (token === requestId) detail.value = result
  } catch (error) {
    if (token === requestId) loadError.value = getErrorMessage(error)
  } finally {
    if (token === requestId) loading.value = false
  }
}

watch(() => props.timesheetId, load, { immediate: true })

async function decide(decision: Decision, note: string) {
  const sheet = detail.value
  if (!sheet || busy.value) return
  busy.value = true
  try {
    if (decision === 'approve') {
      await timesheetsApi.approve(sheet.id)
      toast.success(`Approved ${sheet.user?.name ?? 'timesheet'}'s week`)
    } else {
      await timesheetsApi.reject(sheet.id, note)
      toast.success(`Sent ${sheet.user?.name ?? 'the timesheet'} back for changes`)
    }
    emit('changed')
    emit('close')
  } catch (error) {
    toast.error(getErrorMessage(error))
    // Someone else may have reviewed it already: show the current state.
    if (isAxiosError(error) && error.response?.status === 409) {
      emit('changed')
      await load()
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Sheet :open="timesheetId !== null" @update:open="(open: boolean) => !open && emit('close')">
    <SheetContent
      :side="isPhone ? 'bottom' : 'right'"
      :class="[
        // A phone gets a bottom sheet 92% of the screen high; the decision footer (or the scroll area) owns the safe-area padding.
        isPhone ? 'h-[92dvh] gap-0 p-0 pb-0!' : 'w-full gap-0 p-0 sm:max-w-4xl',
        // The shared close button is 28px: give it a 40px tap area on touch screens.
        'pointer-coarse:[&>button.absolute]:top-2.5 pointer-coarse:[&>button.absolute]:right-2.5 pointer-coarse:[&>button.absolute]:size-10',
      ]"
    >
      <SheetHeader class="border-b border-border/70 pr-12 pointer-coarse:pr-14">
        <div class="flex items-center gap-3">
          <UserAvatar v-if="detail?.user" :user="detail.user" size="lg" />
          <Skeleton v-else class="size-11 shrink-0 rounded-full" />
          <div class="min-w-0 flex-1">
            <SheetTitle class="truncate">{{ detail?.user?.name ?? 'Timesheet' }}</SheetTitle>
            <SheetDescription class="truncate">
              <template v-if="detail">
                <template v-if="detail.user?.title">{{ detail.user.title }} · </template>Week of {{ formatWeekRange(detail.weekStart) }}
              </template>
              <template v-else>Loading timesheet</template>
            </SheetDescription>
          </div>
        </div>
        <div v-if="detail" class="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1">
          <TimesheetStatusBadge :status="detail.status" />
          <Badge v-if="waiting?.overdue" variant="warning" class="rounded-full"><Hourglass /> {{ waiting.label }}</Badge>
          <span v-if="detail.submittedAt" class="text-xs text-muted-foreground" :title="formatDateTime(detail.submittedAt)">
            Submitted {{ timeAgo(detail.submittedAt) }}
          </span>
        </div>
      </SheetHeader>

      <div
        :class="[
          'min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4',
          !(detail && canReview) && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
        ]"
      >
        <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Loading timesheet">
          <Skeleton class="h-[4.5rem] rounded-xl" />
          <Skeleton v-for="index in 3" :key="index" class="h-28 rounded-xl" :delay="index" />
        </div>

        <EmptyState v-else-if="loadError" title="This timesheet did not load" :description="loadError">
          <Button class="pointer-coarse:h-10" @click="load">Try again</Button>
        </EmptyState>

        <template v-else-if="detail">
          <TimesheetStatStrip :items="strip" label="Timesheet summary" />

          <TimesheetBanner v-if="isOwn && detail.status === 'submitted'" tone="info" :icon="UserRound" title="This is your own timesheet">
            Someone else reviews it. You can look, but not approve or send it back.
          </TimesheetBanner>

          <TimesheetBanner v-if="notes.length" tone="info" :icon="Info" title="Worth a look">
            <p v-for="note in notes" :key="note">{{ note }}</p>
            <p class="text-muted-foreground">This is only a hint: the entries below may be right.</p>
          </TimesheetBanner>

          <TimesheetBanner v-if="reviewed" :tone="reviewed.tone" :icon="reviewed.icon" :title="reviewed.title">
            <template v-if="reviewed.by">By {{ reviewed.by }}, </template>{{ timeAgo(detail.reviewedAt) }}.
            <blockquote v-if="detail.reviewNote" class="mt-2 border-l-2 border-warning/60 pl-3 text-sm whitespace-pre-line text-foreground">
              {{ detail.reviewNote }}
            </blockquote>
          </TimesheetBanner>

          <blockquote v-if="detail.note" class="rounded-xl border-l-2 border-primary bg-muted/50 px-4 py-3">
            <p class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Note from {{ name }}</p>
            <p class="mt-1 text-sm whitespace-pre-line">{{ detail.note }}</p>
          </blockquote>

          <Card class="gap-0 py-0">
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 px-3 py-3.5 sm:px-4">
              <h3 class="text-sm font-semibold">Time logged</h3>
              <p class="text-xs text-muted-foreground tabular-nums">
                {{ detail.entries.length }} {{ detail.entries.length === 1 ? 'activity' : 'activities' }} ·
                <span class="font-medium text-foreground">{{ formatHoursMinutes(total) }}</span> in total
              </p>
            </div>
            <TimesheetDaySection v-for="day in days" :key="day.date" :day="day" :entries="groups[day.day] ?? []" readonly />
          </Card>
        </template>
      </div>

      <TimesheetDecision v-if="detail && canReview" :key="detail.id" :person-name="name" :busy="busy" @confirm="decide" @cancel="emit('close')" />
    </SheetContent>
  </Sheet>
</template>
