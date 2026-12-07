<script setup lang="ts">
import { BellRing, CalendarClock, CheckCircle2, CircleDashed, Eye, Hourglass, PencilLine, Search, SearchX, Send, Undo2, Users } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { formatDate, timeAgo, todayInput } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import {
  countByStatus,
  filterBoardRows,
  formatHoursMinutes,
  formatWeekRange,
  missedActionNote,
  mondayOf,
  resolveWeek,
  submittedShare,
  waitingInfo,
} from '../timesheet-format'
import { type BoardRow, type BoardStatus, type TimesheetBoard, timesheetsApi } from '../timesheets.api'
import TimesheetBanner from './TimesheetBanner.vue'
import TimesheetStatStrip, { type StatStripItem } from './TimesheetStatStrip.vue'
import TimesheetStatusBadge from './TimesheetStatusBadge.vue'
import TimesheetWeekSwitcher from './TimesheetWeekSwitcher.vue'

/**
 * Who has and has not submitted for a week: the week card, a clickable strip of counts that filters the list, a
 * banner with the deadline, and a nudge for those who have not submitted.
 */
const props = defineProps<{ refreshKey: number }>()
const emit = defineEmits<{ open: [timesheetId: string] }>()

/** People in these states are nudged by "Remind". */
const REMINDABLE: BoardStatus[] = ['missing', 'draft', 'rejected']

const confirm = useConfirm()
const weekStart = ref(resolveWeek(undefined, todayInput()))
const board = ref<TimesheetBoard | null>(null)
const loading = ref(false)
const loadError = ref<string | null>(null)
const filter = ref<BoardStatus | null>(null)
const search = ref('')
const reminding = ref(false)
let requestId = 0

const today = computed(() => board.value?.today ?? todayInput())
const rows = computed(() => board.value?.rows ?? [])
const counts = computed(() => ({ ...countByStatus(rows.value), ...board.value?.counts }))
const visible = computed(() => filterBoardRows(rows.value, filter.value, search.value))
const remindable = computed(() => REMINDABLE.reduce((sum, status) => sum + counts.value[status], 0))
const overdue = computed(() => Boolean(board.value) && board.value!.dueDate < today.value)
const share = computed(() => submittedShare(counts.value))
const scopeText = computed(() => (board.value?.scope === 'all' ? 'Everyone in the organization' : 'The people you lead'))

/** Counts that are zero read neutral; the ones that need attention are coloured when there is something there. */
const TILES: Array<{ status: BoardStatus; label: string; icon: StatStripItem['icon']; tone: StatStripItem['tone'] }> = [
  { status: 'submitted', label: 'Submitted', icon: Send, tone: 'warning' },
  { status: 'approved', label: 'Approved', icon: CheckCircle2, tone: 'success' },
  { status: 'draft', label: 'Draft', icon: PencilLine, tone: 'neutral' },
  { status: 'missing', label: 'Not started', icon: CircleDashed, tone: 'danger' },
  { status: 'rejected', label: 'Sent back', icon: Undo2, tone: 'warning' },
]
const strip = computed<StatStripItem[]>(() =>
  TILES.map((tile) => ({
    key: tile.status,
    label: tile.label,
    value: counts.value[tile.status],
    icon: tile.icon,
    tone: counts.value[tile.status] ? tile.tone : 'neutral',
  })),
)

const bannerTitle = computed(() => {
  if (!board.value) return ''
  const due = formatDate(board.value.dueDate, 'EEEE, d MMM')
  return overdue.value ? `Timesheets were due ${due}` : `Timesheets are due ${due}`
})
const consequence = computed(() => (board.value?.required === false ? '' : missedActionNote(board.value?.missedAction)))
const filterLabel = computed(() => (filter.value ? (TILES.find((tile) => tile.status === filter.value)?.label ?? '') : ''))

async function load() {
  const id = (requestId += 1)
  loading.value = true
  loadError.value = null
  try {
    const result = await timesheetsApi.board(weekStart.value)
    if (id === requestId) board.value = result
  } catch (error) {
    if (id !== requestId) return
    loadError.value = getErrorMessage(error)
    board.value = null
    toast.error(loadError.value)
  } finally {
    if (id === requestId) loading.value = false
  }
}

watch([weekStart, () => props.refreshKey], () => void load(), { immediate: true })

function changeWeek(next: string) {
  filter.value = null
  weekStart.value = mondayOf(next)
}

function setFilter(key: string | null) {
  filter.value = key as BoardStatus | null
}

/** The server nudges the whole week at once, so this asks first and says who it reaches. */
async function remind() {
  if (reminding.value || !remindable.value) return
  const count = remindable.value
  const confirmed = await confirm({
    title: `Remind ${count} ${count === 1 ? 'person' : 'people'}?`,
    description: `Everyone whose timesheet for ${formatWeekRange(weekStart.value)} is not started, a draft or sent back gets a notification.`,
    confirmLabel: 'Send reminders',
  })
  if (!confirmed) return
  reminding.value = true
  try {
    const { reminded } = await timesheetsApi.remind(weekStart.value)
    toast.success(reminded ? `Reminded ${reminded} ${reminded === 1 ? 'person' : 'people'}` : 'Nobody needed a reminder')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    reminding.value = false
  }
}

/** A sheet can be opened once it is sent in: drafts stay private to their owner. */
const openable = (row: BoardRow) => Boolean(row.timesheetId) && row.status !== 'draft'
const openRow = (row: BoardRow) => row.timesheetId && openable(row) && emit('open', row.timesheetId)
const sentLine = (row: BoardRow) => {
  if (!row.submittedAt || row.status === 'missing') return ''
  return `Sent ${timeAgo(row.submittedAt)}`
}
const isWaitingLong = (row: BoardRow) => row.status === 'submitted' && waitingInfo(row.submittedAt)?.overdue === true
const peopleText = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`
</script>

<template>
  <div class="space-y-4">
    <TimesheetWeekSwitcher class="w-full" :week-start="weekStart" :today="today" :disabled="loading" @change="changeWeek">
      <Badge v-if="board" :variant="overdue ? 'destructive' : 'warning'" class="rounded-full">
        <Hourglass /> {{ overdue ? 'Was due' : 'Due' }} {{ formatDate(board.dueDate, 'EEE, d MMM') }}
      </Badge>
      <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :loading="reminding" :disabled="!remindable || reminding || loading" @click="remind">
        <BellRing /> {{ remindable ? `Remind ${remindable} not submitted` : 'Nobody to remind' }}
      </Button>
    </TimesheetWeekSwitcher>

    <div v-if="loading && !board" class="space-y-3" aria-busy="true" aria-label="Loading this week">
      <Skeleton class="h-14 rounded-xl" />
      <Skeleton class="h-[4.5rem] rounded-xl" />
      <Skeleton v-for="index in 4" :key="index" class="h-14 rounded-xl" :delay="index" />
    </div>

    <EmptyState v-else-if="loadError && !board" :icon="Users" title="This week did not load" :description="loadError">
      <Button class="pointer-coarse:h-10" @click="load">Try again</Button>
    </EmptyState>

    <template v-else-if="board">
      <TimesheetBanner :tone="overdue && remindable ? 'warning' : 'info'" :icon="CalendarClock" :title="bannerTitle" :urgent="overdue && remindable > 0">
        <template v-if="share.total">
          <span class="font-semibold tabular-nums">{{ share.percent }}%</span> of {{ board.scope === 'all' ? 'everyone' : 'your team' }} has submitted
          ({{ share.submitted }} of {{ share.total }}).
        </template>
        <template v-else>Nobody in scope was employed this week.</template>
        {{ consequence }}
      </TimesheetBanner>

      <TimesheetStatStrip :items="strip" label="Timesheets by status. Pick one to filter the list." selectable :selected="filter" @select="setFilter" />

      <div class="overflow-hidden rounded-xl border border-border/70 bg-card shadow-soft">
        <div class="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2.5 sm:px-4">
          <div class="relative w-64 max-sm:w-full">
            <Search class="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input v-model="search" type="search" class="h-8 ps-8 pointer-coarse:h-10" placeholder="Search people" aria-label="Search people" />
          </div>
          <p class="text-xs text-muted-foreground sm:ms-auto" aria-live="polite">
            <span class="font-medium text-foreground">{{ peopleText(visible.length) }}</span>
            <template v-if="filterLabel"> · {{ filterLabel.toLowerCase() }}</template>
            <span class="max-sm:hidden"> · {{ scopeText }}</span>
          </p>
        </div>

        <EmptyState
          v-if="!rows.length"
          :icon="Users"
          title="No timesheets in this week"
          description="Nobody in your scope was employed this week. People appear here from the week they joined."
        />
        <EmptyState
          v-else-if="!visible.length"
          :icon="SearchX"
          :title="search.trim() ? 'No one matches your search' : 'Nobody with this status'"
          :description="search.trim() ? 'Check the spelling, or clear the search to see everyone.' : 'Pick another status above, or click the active one to clear it.'"
        >
          <div class="flex flex-wrap justify-center gap-2">
            <Button v-if="filter" variant="outline" size="sm" class="pointer-coarse:h-10" @click="filter = null">Show everyone</Button>
            <Button v-if="search" variant="outline" size="sm" class="pointer-coarse:h-10" @click="search = ''">Clear search</Button>
          </div>
        </EmptyState>

        <ul v-else :class="['divide-y divide-border/60 transition-opacity', loading && 'opacity-60']">
          <li v-for="row in visible" :key="row.user.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-4">
            <UserAvatar :user="row.user" size="md" />
            <div class="min-w-0 flex-1 basis-40">
              <button
                v-if="openable(row)"
                type="button"
                class="block max-w-full truncate rounded-sm text-start text-sm font-medium hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                @click="openRow(row)"
              >
                {{ row.user.name }}
              </button>
              <p v-else class="truncate text-sm font-medium">{{ row.user.name }}</p>
              <p v-if="row.user.title" class="truncate text-xs text-muted-foreground">{{ row.user.title }}</p>
              <p
                v-if="sentLine(row)"
                :class="['flex items-center gap-1 text-xs', isWaitingLong(row) ? 'font-medium text-amber-700 dark:text-warning' : 'text-muted-foreground']"
              >
                <Hourglass v-if="isWaitingLong(row)" class="size-3" aria-hidden="true" />{{ sentLine(row) }}
              </p>
            </div>
            <span class="w-16 text-right text-sm font-semibold tabular-nums">{{ row.status === 'missing' ? '–' : formatHoursMinutes(row.totalMinutes) }}</span>
            <TimesheetStatusBadge :status="row.status" />
            <Button
              v-if="openable(row)"
              variant="outline"
              size="sm"
              class="pointer-coarse:h-10"
              :aria-label="`Open ${row.user.name}'s timesheet`"
              @click="openRow(row)"
            >
              <Eye /> Open
            </Button>
            <span v-else class="w-[4.4rem] max-sm:hidden" aria-hidden="true" />
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
