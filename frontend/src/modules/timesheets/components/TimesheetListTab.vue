<script setup lang="ts">
import { CheckCircle2, ClipboardList, Hourglass, Inbox, ListChecks, Search, SearchX, Undo2, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import { DateField, SelectField, type SelectFieldOption } from '@/components/forms'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import FieldLabel from './FieldLabel.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { todayInput } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { useAuthStore } from '@/modules/auth/auth.store'
import { canReviewSheet, isMonday, matchesPerson, mondayOf, summarizeSettled, waitingInfo } from '../timesheet-format'
import { WAITING_HIGHLIGHT_DAYS } from '../timesheet-status'
import { type Timesheet, type TimesheetStatus, timesheetsApi } from '../timesheets.api'
import SendBackDialog from './SendBackDialog.vue'
import TimesheetList from './TimesheetList.vue'

/**
 * `review`: sheets waiting for the signed-in reviewer, oldest first, with approving and sending back, one by one or
 * for a selection.
 * `all`: every sheet in their scope, filtered by status and week.
 */
const props = defineProps<{
  mode: 'review' | 'all'
  /** Changes when a sheet was reviewed elsewhere (the detail panel), so the list reloads. */
  refreshKey: number
}>()
const emit = defineEmits<{
  open: [sheet: Timesheet]
  changed: []
  /** How many sheets wait for this reviewer (review mode, after every load). */
  counted: [count: number]
  /** The empty state's shortcut to the week board. */
  seeWeek: []
}>()

const LIST_LIMIT = 300
const auth = useAuthStore()
const confirm = useConfirm()

const sheets = ref<Timesheet[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const selected = ref<string[]>([])
const busyId = ref<string | null>(null)
const bulkBusy = ref(false)
const sendBackTarget = ref<Timesheet | null>(null)
const bulkSendBackOpen = ref(false)
const sendBackBusy = ref(false)
const search = ref('')

const statusFilter = ref<string>('all')
const weekFilter = ref('')
const statusOptions: SelectFieldOption[] = [
  { value: 'all', label: 'Any status' },
  { value: 'submitted', label: 'Waiting for review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Sent back' },
]

const reviewable = (sheet: Timesheet) => canReviewSheet(sheet, auth.user?.id)
const visible = computed(() => sheets.value.filter((sheet) => matchesPerson(sheet.user?.name, search.value)))
const reviewableSheets = computed(() => visible.value.filter(reviewable))
const allSelected = computed(() => reviewableSheets.value.length > 0 && selected.value.length === reviewableSheets.value.length)
const chosen = computed(() => reviewableSheets.value.filter((sheet) => selected.value.includes(sheet.id)))
const overdueCount = computed(() => sheets.value.filter((sheet) => reviewable(sheet) && waitingInfo(sheet.submittedAt)?.overdue).length)
const busy = computed(() => bulkBusy.value || sendBackBusy.value)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    if (props.mode === 'review') {
      const result = await timesheetsApi.list({ view: 'team', status: 'submitted' })
      // Oldest first: the ones that have waited longest come first.
      sheets.value = [...result].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''))
      emit('counted', sheets.value.filter(reviewable).length)
    } else {
      sheets.value = await timesheetsApi.list({
        view: 'team',
        status: statusFilter.value === 'all' ? undefined : (statusFilter.value as TimesheetStatus),
        weekStart: weekFilter.value || undefined,
      })
    }
  } catch (error) {
    loadError.value = getErrorMessage(error)
    toast.error(loadError.value)
  } finally {
    loading.value = false
  }
}

watch(() => props.refreshKey, load)
watch([statusFilter, weekFilter], ([, week]) => {
  // Weeks start on Monday: any date picked means the week that holds it.
  if (week && !isMonday(week)) weekFilter.value = mondayOf(week)
  else void load()
})
// What is selected is always on screen: sheets that were reviewed, or that a search hides, drop out.
watch(reviewableSheets, (list) => {
  const kept = selected.value.filter((id) => list.some((sheet) => sheet.id === id))
  if (kept.length !== selected.value.length) selected.value = kept
})
void load()

function toggleAll(checked: boolean | 'indeterminate') {
  selected.value = checked === true ? reviewableSheets.value.map((sheet) => sheet.id) : []
}

async function approve(sheet: Timesheet) {
  if (busyId.value || busy.value) return
  busyId.value = sheet.id
  try {
    await timesheetsApi.approve(sheet.id)
    toast.success(`Approved ${sheet.user?.name ?? 'timesheet'}'s week`)
    emit('changed')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    busyId.value = null
    await load()
  }
}

async function approveSelected() {
  const batch = [...chosen.value]
  if (!batch.length || busy.value) return
  const confirmed = await confirm({
    title: `Approve ${batch.length} ${batch.length === 1 ? 'timesheet' : 'timesheets'}?`,
    description: 'Approved hours go to payroll and the weeks can no longer be changed.',
    confirmLabel: `Approve ${batch.length}`,
  })
  if (!confirmed) return
  bulkBusy.value = true
  try {
    const results = await Promise.allSettled(batch.map((sheet) => timesheetsApi.approve(sheet.id)))
    report(batch, results, 'approved')
  } finally {
    bulkBusy.value = false
    await load()
  }
}

async function sendBack(note: string) {
  const target = sendBackTarget.value
  if (!target || sendBackBusy.value) return
  sendBackBusy.value = true
  try {
    await timesheetsApi.reject(target.id, note)
    toast.success(`Sent ${target.user?.name ?? 'the timesheet'} back for changes`)
    sendBackTarget.value = null
    emit('changed')
    await load()
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    sendBackBusy.value = false
  }
}

/** One reason for everyone selected. */
async function sendBackSelected(note: string) {
  const batch = [...chosen.value]
  if (!batch.length || busy.value) return
  sendBackBusy.value = true
  try {
    const results = await Promise.allSettled(batch.map((sheet) => timesheetsApi.reject(sheet.id, note)))
    report(batch, results, 'sent back')
    bulkSendBackOpen.value = false
  } finally {
    sendBackBusy.value = false
    await load()
  }
}

/** Toasts for a batch (some may have worked and some not); the ones that failed stay selected. */
function report(batch: Timesheet[], results: Array<PromiseSettledResult<unknown>>, verb: string) {
  const { done, failedIndexes, firstReason } = summarizeSettled(results)
  selected.value = failedIndexes.map((index) => batch[index]!.id)
  if (done) {
    toast.success(`${done} ${done === 1 ? 'timesheet' : 'timesheets'} ${verb}`)
    emit('changed')
  }
  if (failedIndexes.length) {
    toast.error(`${failedIndexes.length} could not be ${verb} and stay selected. ${getErrorMessage(firstReason)}`)
  }
}
</script>

<template>
  <div class="space-y-3">
    <div v-if="mode === 'all'" class="grid gap-2 sm:grid-cols-[14rem_14rem] sm:items-end">
      <div class="space-y-1">
        <FieldLabel for="timesheet-status-filter" small>Status</FieldLabel>
        <SelectField id="timesheet-status-filter" v-model="statusFilter" :options="statusOptions" aria-label="Status" class="pointer-coarse:h-10" />
      </div>
      <div class="space-y-1">
        <FieldLabel for="timesheet-week-filter" small>Week containing</FieldLabel>
        <DateField
          id="timesheet-week-filter"
          v-model="weekFilter"
          placeholder="Any week"
          aria-label="Week containing"
          class="pointer-coarse:h-10"
          :presets="false"
          :max="todayInput()"
        />
      </div>
    </div>

    <div class="overflow-hidden rounded-xl border border-border/70 bg-card shadow-soft">
      <!-- Search and what is in the list -->
      <div class="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2.5 sm:px-4">
        <div class="relative w-64 max-sm:w-full">
          <Search class="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input v-model="search" type="search" class="h-8 ps-8 pointer-coarse:h-10" placeholder="Search people" aria-label="Search people" />
        </div>
        <div v-if="sheets.length" class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:ms-auto">
          <span class="font-medium text-foreground">
            {{ visible.length }} {{ mode === 'review' ? (visible.length === 1 ? 'timesheet to review' : 'timesheets to review') : visible.length === 1 ? 'timesheet' : 'timesheets' }}
          </span>
          <Badge v-if="mode === 'review' && overdueCount" variant="warning" class="rounded-full">
            <Hourglass /> {{ overdueCount }} waiting over {{ WAITING_HIGHLIGHT_DAYS }} days
          </Badge>
          <span v-if="mode === 'review'">Oldest first</span>
        </div>
      </div>

      <!-- Select all, and what to do with the selection -->
      <div
        v-if="mode === 'review' && reviewableSheets.length"
        :class="['flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-3 py-2 sm:px-4', selected.length ? 'bg-primary/5' : 'bg-muted/30']"
      >
        <div class="flex items-center gap-2 text-[13px]">
          <!-- The whole 40px square is the tap target for the small checkbox -->
          <label class="-m-3 flex size-10 shrink-0 items-center justify-center pointer-fine:m-0 pointer-fine:size-4">
            <Checkbox id="timesheet-select-all" :model-value="allSelected" aria-label="Select all waiting timesheets" @update:model-value="toggleAll" />
          </label>
          <FieldLabel for="timesheet-select-all" class="flex min-h-10 cursor-pointer items-center text-[13px] font-normal pointer-fine:min-h-0">
            <span v-if="selected.length" class="font-medium" aria-live="polite">{{ selected.length }} selected</span>
            <span v-else>Select all ({{ reviewableSheets.length }})</span>
          </FieldLabel>
        </div>
        <div v-if="selected.length" class="flex flex-wrap items-center gap-2 max-sm:w-full sm:ms-auto">
          <Button size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :loading="bulkBusy" :disabled="busy" @click="approveSelected">
            <CheckCircle2 /> Approve selected ({{ selected.length }})
          </Button>
          <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :disabled="busy" @click="bulkSendBackOpen = true">
            <Undo2 /> Send back selected
          </Button>
          <Button variant="ghost" size="sm" class="pointer-coarse:h-10" :disabled="busy" aria-label="Clear selection" @click="selected = []"><X /> Clear</Button>
        </div>
      </div>

      <div v-if="loading && !sheets.length" class="divide-y divide-border/60" aria-busy="true" aria-label="Loading timesheets">
        <div v-for="index in 4" :key="index" class="flex items-center gap-3 px-4 py-3">
          <Skeleton class="size-8 rounded-full" :delay="index" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <Skeleton class="h-3.5 w-40 max-w-full" :delay="index" />
            <Skeleton class="h-3 w-28 max-w-full" :delay="index" />
          </div>
          <Skeleton class="h-7 w-20 rounded-md max-sm:hidden" :delay="index" />
        </div>
      </div>

      <EmptyState v-else-if="loadError && !sheets.length" :icon="Inbox" title="Timesheets did not load" :description="loadError">
        <Button class="pointer-coarse:h-10" @click="load">Try again</Button>
      </EmptyState>

      <EmptyState
        v-else-if="!sheets.length && mode === 'review'"
        :icon="CheckCircle2"
        title="Nothing to review"
        description="You are all caught up. Timesheets your team submits appear here."
      >
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" @click="emit('seeWeek')"><ListChecks /> See who hasn't submitted</Button>
      </EmptyState>
      <EmptyState
        v-else-if="!sheets.length"
        :icon="ClipboardList"
        title="No timesheets found"
        description="Try a different status or week. Drafts are private until they are submitted."
      />
      <EmptyState
        v-else-if="!visible.length"
        :icon="SearchX"
        title="No one matches your search"
        description="Check the spelling, or clear the search to see everyone."
      >
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" @click="search = ''">Clear search</Button>
      </EmptyState>

      <template v-else>
        <TimesheetList
          v-model:selected="selected"
          :timesheets="visible"
          :selectable="mode === 'review'"
          :show-status="mode === 'all'"
          :busy-id="busyId"
          :disabled="busy"
          :class="loading && 'opacity-60 transition-opacity'"
          @open="(sheet) => emit('open', sheet)"
          @approve="approve"
          @send-back="(sheet) => (sendBackTarget = sheet)"
        />
        <p v-if="sheets.length >= LIST_LIMIT" class="border-t border-border/60 px-4 py-2.5 text-center text-xs text-muted-foreground">
          Showing the latest {{ LIST_LIMIT }} timesheets. Pick a week to narrow the list.
        </p>
      </template>
    </div>

    <SendBackDialog
      :open="sendBackTarget !== null"
      :person-name="sendBackTarget?.user?.name ?? 'The employee'"
      :loading="sendBackBusy"
      @confirm="sendBack"
      @cancel="sendBackTarget = null"
    />
    <SendBackDialog
      :open="bulkSendBackOpen"
      person-name="Everyone selected"
      :count="chosen.length"
      :loading="sendBackBusy"
      @confirm="sendBackSelected"
      @cancel="bulkSendBackOpen = false"
    />
  </div>
</template>
