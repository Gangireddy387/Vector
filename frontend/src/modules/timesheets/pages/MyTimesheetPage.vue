<script setup lang="ts">
import { useEventListener, useIntervalFn } from '@vueuse/core'
import { isAxiosError } from 'axios'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Eraser,
  Fingerprint,
  History,
  Info,
  ListChecks,
  NotebookPen,
  Send,
  Undo,
  Undo2,
} from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/composables/useConfirm'
import { describeDue, formatDate, timeAgo, todayInput } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { useHrAccess } from '@/lib/hr-access'
import FieldLabel from '../components/FieldLabel.vue'
import ImportChoiceDialog from '../components/ImportChoiceDialog.vue'
import RecentWeeksList from '../components/RecentWeeksList.vue'
import TimesheetBanner from '../components/TimesheetBanner.vue'
import TimesheetDaySection from '../components/TimesheetDaySection.vue'
import TimesheetStatStrip, { type StatStripItem } from '../components/TimesheetStatStrip.vue'
import TimesheetWeekSwitcher from '../components/TimesheetWeekSwitcher.vue'
import {
  type EntryDraft,
  MAX_ENTRIES,
  MAX_SHEET_NOTE_LENGTH,
  draftFromEntry,
  draftsForOpenDays,
  draftsToInputs,
  formatHoursMinutes,
  isBlankDraft,
  mergeDrafts,
  mondayOf,
  resolveWeek,
  snapshotDrafts,
  sortDrafts,
  validateDrafts,
  weekdayName,
} from '../timesheet-format'
import {
  type StateTone,
  copyDraftToNextWorkingDay,
  fillFromAttendance,
  filledWorkingDays,
  newEntryDraft,
  weekState,
} from '../timesheet-grid'
import { type Timesheet, type TimesheetWeek, timesheetsApi } from '../timesheets.api'

const route = useRoute()
const router = useRouter()
const confirm = useConfirm()
const { access, load: loadAccess } = useHrAccess()

const week = ref<TimesheetWeek | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
const drafts = ref<EntryDraft[]>([])
const note = ref('')
const noteOpen = ref(false)
/** What the sheet looked like when it was last loaded or saved; compared to find unsaved changes. */
const baseline = ref('')
/** Set after a save or submit was tried, so rows still being filled in only turn red once the person is done. */
const attempted = ref(false)
const busy = ref<'save' | 'submit' | 'withdraw' | null>(null)
const recentKey = ref(0)
const pendingImport = ref<{ title: string; description: string; incoming: EntryDraft[] } | null>(null)
let requestId = 0
/** Ticks so "Saved 2 minutes ago" keeps up. */
const now = ref(Date.now())
useIntervalFn(() => (now.value = Date.now()), 30_000)

const weekStart = computed(() => resolveWeek(route.query.week, todayInput()))
const today = computed(() => week.value?.today ?? todayInput())
const currentWeekStart = computed(() => mondayOf(today.value))

const status = computed(() => week.value?.timesheet?.status ?? null)
const canEdit = computed(() => Boolean(week.value?.canEdit))
const showSkeleton = computed(() => loading.value && week.value?.weekStart !== weekStart.value)
const showWeek = computed(() => week.value !== null && week.value.weekStart === weekStart.value)

const validation = computed(() => validateDrafts(drafts.value, week.value?.days ?? []))
const hasEntries = computed(() => drafts.value.some((draft) => !isBlankDraft(draft)))
const dirty = computed(() => canEdit.value && snapshotDrafts(drafts.value, note.value) !== baseline.value)

const draftsByDay = computed(() => Array.from({ length: 7 }, (_, day) => drafts.value.filter((draft) => draft.day === day)))

/** Conflicts always show; rows still being filled in show once a save or submit was attempted. */
const visibleIssues = computed(() => {
  const result: Record<string, string[]> = {}
  for (const [key, issues] of Object.entries(validation.value.entries)) {
    const shown = issues.filter((issue) => issue.kind === 'conflict' || attempted.value).map((issue) => issue.message)
    if (shown.length) result[key] = shown
  }
  return result
})

/** Names used before (last week, task time logs, this sheet), offered while typing a project or an activity. */
const unique = (values: Array<string | null | undefined>) => [...new Set(values.map((value) => value?.trim() ?? '').filter(Boolean))]
const projectNames = computed(() =>
  unique([
    ...(week.value?.previousEntries ?? []).map((entry) => entry.project),
    ...drafts.value.map((draft) => draft.project),
    ...(week.value?.workLogEntries ?? []).map((entry) => entry.project),
  ]),
)
const activityNames = computed(() =>
  unique([
    ...(week.value?.previousEntries ?? []).map((entry) => entry.activity),
    ...(week.value?.workLogEntries ?? []).map((entry) => entry.activity),
    ...drafts.value.map((draft) => draft.activity),
  ]),
)

const overdueConsequence = computed(() =>
  week.value?.missedAction === 'lop'
    ? 'Working days in a week without a submitted timesheet count as loss of pay (LOP).'
    : 'HR can see this week flagged as missing until you submit it.',
)
const tooOld = computed(() => Boolean(week.value) && !canEdit.value && status.value !== 'submitted' && status.value !== 'approved')
const hasPunches = computed(() => Boolean(week.value?.days.some((day) => day.checkInAt && day.checkOutAt)))

// ---------------------------------------------------------------- figures

const totalMinutes = computed(() => validation.value.totalMinutes)
const expectedMinutes = computed(() => week.value?.expectedMinutes ?? 0)
const punchedMinutes = computed(() => week.value?.punchedMinutes ?? 0)
const weekOver = computed(() => (week.value?.days ?? []).every((day) => !day.future))
const totalTone = computed(() => weekState(totalMinutes.value, expectedMinutes.value, weekOver.value))
const days = computed(() => filledWorkingDays(week.value?.days ?? [], validation.value.dayMinutes))

const TONE_TEXT: Record<StateTone, string> = {
  success: 'text-success',
  warning: 'text-amber-700 dark:text-warning',
  danger: 'text-destructive',
  neutral: 'text-foreground',
}

const statusItem = computed<StatStripItem>(() => {
  const sheet = week.value?.timesheet
  if (status.value === 'approved') {
    return { key: 'status', label: 'Status', value: 'Approved', tone: 'success', icon: CheckCircle2, hint: sheet?.reviewedAt ? timeAgo(sheet.reviewedAt) : undefined }
  }
  if (status.value === 'submitted') {
    return { key: 'status', label: 'Status', value: 'Submitted', tone: 'info', icon: Clock, hint: sheet?.submittedAt ? timeAgo(sheet.submittedAt) : undefined }
  }
  const w = week.value
  return {
    key: 'due',
    label: w?.overdue ? 'Was due' : 'Due',
    value: w ? formatDate(w.dueDate, 'EEE d MMM') : '—',
    icon: CalendarClock,
    tone: w?.overdue ? 'danger' : 'warning',
    hint: !w ? undefined : !w.required ? 'Not required' : status.value === 'rejected' ? 'Sent back for changes' : describeDue(w.dueDate),
  }
})

const strip = computed<StatStripItem[]>(() => [
  {
    key: 'total',
    label: 'Week total',
    value: formatHoursMinutes(totalMinutes.value),
    icon: Clock,
    tone: totalTone.value,
    hint: expectedMinutes.value ? `of ${formatHoursMinutes(expectedMinutes.value)} expected` : undefined,
  },
  { key: 'punched', label: 'Punched', value: formatHoursMinutes(punchedMinutes.value), icon: Fingerprint, hint: 'From attendance' },
  {
    key: 'days',
    label: 'Working days filled',
    value: `${days.value.filled} of ${days.value.total}`,
    icon: ListChecks,
    tone: days.value.total && days.value.filled === days.value.total ? 'success' : 'neutral',
  },
  statusItem.value,
])

const savedText = computed(() => {
  const sheet = week.value?.timesheet
  if (!sheet) return 'Nothing saved yet'
  void now.value
  const ago = sheet.updatedAt ? timeAgo(sheet.updatedAt) : ''
  return ago ? `Saved ${ago}` : 'Saved'
})

// ---------------------------------------------------------------- loading

function applyWeek(result: TimesheetWeek) {
  week.value = result
  drafts.value = sortDrafts((result.timesheet?.entries ?? []).map(draftFromEntry))
  note.value = result.timesheet?.note ?? ''
  noteOpen.value = Boolean(note.value)
  baseline.value = snapshotDrafts(drafts.value, note.value)
  attempted.value = false
}

async function loadWeek(target = weekStart.value) {
  const id = (requestId += 1)
  loading.value = true
  loadError.value = null
  try {
    const result = await timesheetsApi.week(target)
    if (id === requestId) applyWeek(result)
  } catch (error) {
    if (id !== requestId) return
    loadError.value = getErrorMessage(error)
    if (week.value?.weekStart !== target) week.value = null
    toast.error(loadError.value)
  } finally {
    if (id === requestId) loading.value = false
  }
}

watch(weekStart, (target) => void loadWeek(target), { immediate: true })
onMounted(() => void loadAccess(true))

/** The server's answer to a save or submit replaces what is on screen. */
function applySaved(timesheet: Timesheet) {
  if (!week.value) return
  const open = timesheet.status === 'draft' || timesheet.status === 'rejected'
  week.value = {
    ...week.value,
    timesheet,
    canEdit: open && week.value.canEdit,
    overdue: week.value.overdue && open,
  }
  drafts.value = sortDrafts(timesheet.entries.map(draftFromEntry))
  note.value = timesheet.note ?? ''
  baseline.value = snapshotDrafts(drafts.value, note.value)
  attempted.value = false
  recentKey.value += 1
}

// ---------------------------------------------------------------- leaving with unsaved changes

async function confirmDiscard() {
  if (!dirty.value) return true
  return confirm({
    title: 'Leave without saving?',
    description: 'You have changes to this timesheet that are not saved. If you leave now they will be lost.',
    confirmLabel: 'Leave',
    cancelLabel: 'Stay',
    destructive: true,
  })
}

onBeforeRouteLeave(() => confirmDiscard())
onBeforeRouteUpdate(() => confirmDiscard())
useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
})

function openWeek(target: string) {
  if (target === weekStart.value) return
  void router.push({ name: 'timesheets', query: target === currentWeekStart.value ? {} : { week: target } })
}

// ---------------------------------------------------------------- editing

function addEntry(day: number) {
  const info = week.value?.days.find((candidate) => candidate.day === day)
  if (!info || drafts.value.length >= MAX_ENTRIES) return
  drafts.value = sortDrafts([...drafts.value, newEntryDraft(drafts.value, info)])
}

function patchEntry(key: string, changes: Partial<EntryDraft>) {
  const entry = drafts.value.find((draft) => draft.key === key)
  if (entry) Object.assign(entry, changes)
}

function removeEntry(key: string) {
  drafts.value = drafts.value.filter((draft) => draft.key !== key)
}

function copyEntry(key: string) {
  if (!week.value) return
  const result = copyDraftToNextWorkingDay(drafts.value, key, week.value.days)
  if ('error' in result) {
    toast.info(result.error === 'too-many' ? `A timesheet can have at most ${MAX_ENTRIES} entries` : 'No later working day this week to copy to')
    return
  }
  drafts.value = result.drafts
  const target = week.value.days[result.day]
  toast.success(`Copied to ${target ? weekdayName(target.date) : 'the next working day'}`)
}

function startImport(incoming: EntryDraft[], title: string, emptyMessage: string) {
  if (!incoming.length) {
    toast.info(emptyMessage)
    return
  }
  if (!hasEntries.value) {
    drafts.value = sortDrafts(incoming)
    toast.success(`Added ${incoming.length} ${incoming.length === 1 ? 'entry' : 'entries'}`)
    return
  }
  pendingImport.value = {
    title,
    description: `You already have entries this week. Add the ${incoming.length} new ${incoming.length === 1 ? 'entry' : 'entries'} to them (anything already there is skipped), or replace all of your entries.`,
    incoming,
  }
}

function copyLastWeek() {
  if (!week.value) return
  startImport(draftsForOpenDays(week.value.previousEntries, week.value.days), 'Copy last week', 'Last week has no entries to copy.')
}

function fillFromTaskLogs() {
  if (!week.value) return
  startImport(
    draftsForOpenDays(week.value.workLogEntries, week.value.days),
    'Fill from my task time logs',
    'No time is logged on your tasks for the days you can fill.',
  )
}

/** One entry per punched working day that has nothing yet, taking From and To from the punches. */
function fillFromPunches() {
  if (!week.value) return
  const { added, needsProject } = fillFromAttendance(drafts.value, week.value.days, week.value.previousEntries)
  if (!added.length) {
    toast.info('Nothing to fill', { description: 'Every punched working day already has entries.' })
    return
  }
  drafts.value = sortDrafts([...drafts.value, ...added])
  toast.success(`Filled ${added.length} ${added.length === 1 ? 'day' : 'days'} from attendance`, {
    description: needsProject ? 'Add the project for each day.' : 'Check the project, and split a day into activities if you did more than one thing.',
  })
}

function finishImport(mode: 'replace' | 'merge') {
  const request = pendingImport.value
  pendingImport.value = null
  if (!request) return
  drafts.value = sortDrafts(mode === 'replace' ? request.incoming : mergeDrafts(drafts.value, request.incoming))
}

async function clearEntries() {
  const confirmed = await confirm({
    title: 'Clear all entries?',
    description: 'Every entry on this timesheet is removed from the screen. Nothing changes on the server until you save.',
    confirmLabel: 'Clear entries',
    destructive: true,
  })
  if (confirmed) drafts.value = []
}

// ---------------------------------------------------------------- saving

const isConflict = (error: unknown) => isAxiosError(error) && error.response?.status === 409

async function scrollToFirstIssue() {
  await nextTick()
  document.querySelector('[data-invalid="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

async function save(submit: boolean) {
  if (!week.value || !canEdit.value || busy.value) return
  attempted.value = true
  if (!validation.value.valid) {
    toast.error('Fix the highlighted problems first')
    void scrollToFirstIssue()
    return
  }
  if (submit && validation.value.totalMinutes <= 0) {
    toast.error('Add some time before submitting')
    return
  }
  busy.value = submit ? 'submit' : 'save'
  try {
    const input = { weekStart: week.value.weekStart, entries: draftsToInputs(drafts.value), note: note.value.trim() || null }
    const timesheet = submit ? await timesheetsApi.submitWeek(input) : await timesheetsApi.saveWeek(input)
    applySaved(timesheet)
    toast.success(submit ? 'Timesheet submitted for review' : 'Draft saved')
  } catch (error) {
    toast.error(getErrorMessage(error))
    // The sheet changed under us (for example it was submitted elsewhere): show what is really there.
    if (isConflict(error)) await loadWeek(weekStart.value)
  } finally {
    busy.value = null
  }
}

async function withdraw() {
  const sheet = week.value?.timesheet
  if (!sheet || busy.value) return
  const confirmed = await confirm({
    title: 'Withdraw this timesheet?',
    description: 'It goes back to a draft so you can make changes. Submit it again when you are done.',
    confirmLabel: 'Withdraw',
  })
  if (!confirmed) return
  busy.value = 'withdraw'
  try {
    await timesheetsApi.withdraw(sheet.id)
    toast.success('Timesheet withdrawn. You can edit it again.')
    recentKey.value += 1
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    busy.value = null
    await loadWeek(weekStart.value)
  }
}
</script>

<template>
  <PageFrame>
    <PageHeader title="Timesheets" description="Log what you worked on each day, then send the week for approval.">
      <template v-if="access?.reviewer" #actions>
        <Button as-child variant="outline" class="pointer-coarse:h-10">
          <RouterLink :to="{ name: 'timesheets-review' }"><ClipboardCheck /> Review timesheets</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <TimesheetWeekSwitcher
      class="w-full"
      :week-start="weekStart"
      :today="today"
      :disabled="busy !== null"
      :status="showWeek ? (status ?? 'missing') : undefined"
      @change="openWeek"
    />

    <div v-if="showSkeleton || (loading && !week)" class="space-y-3" aria-busy="true" aria-label="Loading your timesheet">
      <Skeleton class="h-[4.5rem] rounded-xl" />
      <Skeleton v-for="index in 3" :key="index" class="h-28 rounded-xl" :delay="index" />
    </div>

    <EmptyState
      v-else-if="loadError && !showWeek"
      :icon="CalendarClock"
      title="This timesheet did not load"
      :description="loadError"
    >
      <Button @click="loadWeek()">Try again</Button>
    </EmptyState>

    <div v-else-if="week && showWeek" class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
      <div class="min-w-0 space-y-4">
        <!-- Where this week stands -->
        <div v-if="status === 'approved' || status === 'submitted' || status === 'rejected' || week.overdue || tooOld" class="space-y-2">
          <TimesheetBanner v-if="status === 'approved'" tone="success" :icon="CheckCircle2" title="Approved">
            <template v-if="week.timesheet?.reviewedBy">{{ week.timesheet.reviewedBy.name }} approved this week. </template>
            This week is final and its hours go to payroll.
          </TimesheetBanner>

          <TimesheetBanner v-else-if="status === 'submitted'" tone="info" :icon="Clock" title="Waiting for review">
            Submitted {{ timeAgo(week.timesheet?.submittedAt) }}. You cannot change it unless you withdraw it.
            <template #actions>
              <Button variant="outline" size="sm" class="pointer-coarse:h-10" :loading="busy === 'withdraw'" :disabled="busy !== null" @click="withdraw">
                <Undo /> Withdraw
              </Button>
            </template>
          </TimesheetBanner>

          <TimesheetBanner v-else-if="status === 'rejected'" tone="warning" :icon="Undo2" title="Sent back for changes">
            <template v-if="week.timesheet?.reviewedBy">{{ week.timesheet.reviewedBy.name }} sent this week back.</template>
            <template v-else>Your reviewer sent this week back.</template>
            <template v-if="canEdit"> Update your entries and submit again.</template>
            <blockquote
              v-if="week.timesheet?.reviewNote"
              class="mt-2 border-l-2 border-warning/60 pl-3 text-sm whitespace-pre-line text-foreground"
            >
              {{ week.timesheet.reviewNote }}
            </blockquote>
          </TimesheetBanner>

          <TimesheetBanner v-if="week.overdue" tone="danger" :icon="AlertTriangle" title="This timesheet is overdue" urgent>
            It was due on {{ formatDate(week.dueDate, 'EEEE, d MMM') }}. {{ overdueConsequence }}
          </TimesheetBanner>

          <TimesheetBanner v-if="tooOld" tone="info" :icon="Clock" title="This week can no longer be changed">
            Timesheets can only be changed for the last few months. Ask HR if something here needs fixing.
          </TimesheetBanner>
        </div>

        <TimesheetStatStrip :items="strip" label="This week at a glance" />

        <p v-if="validation.sheet.length" class="text-sm text-destructive" aria-live="polite">{{ validation.sheet[0] }}</p>

        <Card class="gap-0 py-0">
          <div class="flex flex-col gap-3 border-b border-border/60 px-3 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-4">
            <div class="min-w-0">
              <h2 class="text-sm font-semibold">{{ canEdit ? 'Your week' : 'Time logged' }}</h2>
              <p class="mt-0.5 text-xs text-muted-foreground">
                {{
                  canEdit
                    ? 'Add an activity for each piece of work with its From and To time. Future days are locked.'
                    : 'What you logged each day this week.'
                }}
              </p>
            </div>
            <div v-if="canEdit" class="flex flex-wrap items-center gap-1.5 sm:justify-end">
              <Button variant="outline" size="sm" class="pointer-coarse:h-10" :disabled="!week.previousEntries.length" @click="copyLastWeek">
                <Copy /> Copy last week
              </Button>
              <Button variant="outline" size="sm" class="pointer-coarse:h-10" :disabled="!week.workLogEntries.length" @click="fillFromTaskLogs">
                <ListChecks /> <span class="sm:hidden">From task time logs</span><span class="max-sm:hidden">Fill from my task time logs</span>
              </Button>
              <Button v-if="hasPunches" variant="outline" size="sm" class="pointer-coarse:h-10" @click="fillFromPunches">
                <Fingerprint /> <span class="sm:hidden">From attendance</span><span class="max-sm:hidden">Fill from attendance</span>
              </Button>
              <Button variant="ghost" size="sm" class="pointer-coarse:h-10" :disabled="!hasEntries" @click="clearEntries"><Eraser /> Clear</Button>
            </div>
          </div>

          <TimesheetDaySection
            v-for="day in week.days"
            :key="day.date"
            :day="day"
            :entries="draftsByDay[day.day] ?? []"
            :projects="week.projects"
            :project-names="projectNames"
            :activity-names="activityNames"
            :issues="visibleIssues"
            :day-issues="validation.days[day.day] ?? []"
            :readonly="!canEdit"
            :today="today"
            :can-add="drafts.length < MAX_ENTRIES"
            @add="addEntry(day.day)"
            @patch="patchEntry"
            @remove="removeEntry"
            @copy="copyEntry"
          />

          <div v-if="(canEdit && noteOpen) || (!canEdit && note)" class="space-y-1.5 border-b border-border/60 px-3 py-3.5 sm:px-4">
            <template v-if="canEdit">
              <FieldLabel for="timesheet-note">Note for your reviewer</FieldLabel>
              <Textarea
                id="timesheet-note"
                v-model="note"
                :maxlength="MAX_SHEET_NOTE_LENGTH"
                rows="3"
                placeholder="Anything your reviewer should know about this week (optional)"
              />
            </template>
            <p v-else class="text-sm text-muted-foreground"><span class="font-medium text-foreground">Your note:</span> {{ note }}</p>
          </div>

          <!-- Week figures -->
          <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-b-2xl bg-muted/50 px-3 py-3 sm:justify-end sm:px-4">
            <p class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Fingerprint class="size-3.5" aria-hidden="true" />Punched
              <span class="font-medium text-foreground tabular-nums">{{ formatHoursMinutes(punchedMinutes) }}</span>
            </p>
            <p class="text-xs text-muted-foreground">
              Expected <span class="font-medium text-foreground tabular-nums">{{ formatHoursMinutes(expectedMinutes) }}</span>
            </p>
            <p class="text-sm text-muted-foreground">
              Week total
              <span :class="['ms-1 text-base font-bold tabular-nums', TONE_TEXT[totalTone]]">{{ formatHoursMinutes(totalMinutes) }}</span>
            </p>
          </div>
        </Card>
      </div>

      <aside class="grid min-w-0 gap-4 md:grid-cols-2 xl:sticky xl:top-4 xl:grid-cols-1" aria-label="How timesheets work and recent weeks">
        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-sm"><Info class="size-4 text-muted-foreground" aria-hidden="true" /> How it works</CardTitle>
          </CardHeader>
          <CardContent>
            <ul class="space-y-2.5 text-[13px] text-muted-foreground">
              <li class="flex gap-2.5">
                <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>Fill in each day with what you worked on and the From and To times. Weeks run Monday to Sunday.</span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>
                  Submit by <span class="font-medium text-foreground">{{ formatDate(week.dueDate, 'EEEE') }}</span> of the following week.
                </span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>Your team lead (or department head or HR) reviews it. If it is sent back, fix it and submit again.</span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>Approved hours go to payroll.</span>
              </li>
            </ul>
          </CardContent>
        </Card>
        <Card class="gap-2">
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-sm"><History class="size-4 text-muted-foreground" aria-hidden="true" /> Recent weeks</CardTitle>
          </CardHeader>
          <RecentWeeksList :selected-week="weekStart" :refresh-key="recentKey" @open="openWeek" />
        </Card>
      </aside>
    </div>

    <!-- Always in reach while editing -->
    <div
      v-if="week && showWeek && canEdit"
      data-bottom-bar
      class="sticky bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card/95 px-3 py-2.5 shadow-elevated backdrop-blur sm:justify-end sm:px-4 md:bottom-3"
    >
      <!-- A phone: the status and the note button on one line, Save and Submit side by side under them -->
      <p
        :class="[
          'flex min-w-0 flex-1 items-center gap-2 text-sm sm:me-auto sm:flex-none',
          dirty ? 'font-medium text-amber-700 dark:text-warning' : 'text-muted-foreground',
        ]"
        aria-live="polite"
      >
        <span v-if="dirty" class="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
        <span class="truncate">{{ dirty ? 'Unsaved changes' : savedText }}</span>
      </p>
      <Button
        variant="ghost"
        size="sm"
        class="pointer-coarse:h-10"
        :aria-pressed="noteOpen"
        :class="noteOpen && 'text-primary'"
        @click="noteOpen = !noteOpen"
      >
        <NotebookPen /> {{ noteOpen ? 'Hide note' : note ? 'Note' : 'Add note' }}
      </Button>
      <div class="flex w-full gap-2 sm:contents">
        <Button
          class="h-10 max-sm:flex-1 sm:pointer-fine:h-8"
          variant="outline"
          :loading="busy === 'save'"
          :disabled="busy !== null || !dirty"
          @click="save(false)"
        >
          {{ dirty ? 'Save draft' : 'Saved' }}
        </Button>
        <Button
          class="h-10 max-sm:flex-1 sm:pointer-fine:h-8"
          :loading="busy === 'submit'"
          :disabled="validation.totalMinutes <= 0 || busy !== null"
          @click="save(true)"
        >
          <Send /> <span class="max-sm:hidden">Submit for review</span><span class="sm:hidden">Submit</span>
        </Button>
      </div>
    </div>

    <ImportChoiceDialog
      :open="pendingImport !== null"
      :title="pendingImport?.title ?? ''"
      :description="pendingImport?.description ?? ''"
      @choose="finishImport"
      @cancel="pendingImport = null"
    />
  </PageFrame>
</template>
