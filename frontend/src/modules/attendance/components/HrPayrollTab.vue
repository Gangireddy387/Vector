<script setup lang="ts">
import { AlertTriangle, CalendarRange, ChevronLeft, ChevronRight, Download, Lock, LockOpen, Wallet } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import ResponsiveTable from '@/components/common/ResponsiveTable.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { cn } from '@/lib/utils'
import { type PayrollPeriod, type PayrollRow, type PayrollSummary, attendanceApi } from '../attendance.api'
import { PERIOD_STATE_META, defaultPayrollMonth, formatDays, formatHours, monthKey, monthLabel, periodState } from '../utils'

const year = ref(new Date().getFullYear())
const periods = ref<PayrollPeriod[]>([])
const periodsError = ref<string | null>(null)
const loadingPeriods = ref(false)
const selected = ref<number | null>(null)
const summary = ref<PayrollSummary | null>(null)
const summaryError = ref<string | null>(null)
const loadingSummary = ref(false)
const actingMonth = ref<number | null>(null)
const downloading = ref(false)
let periodsRequest = 0
let summaryRequest = 0

const confirm = useConfirm()

const hoursSection = ref<HTMLElement | null>(null)

/** Picking a month on a phone: the hours open far below the twelve month cards, so bring them into view. */
async function selectMonth(month: number) {
  selected.value = month
  if (!window.matchMedia('(max-width: 767px)').matches) return
  await nextTick()
  hoursSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const selectedKey = computed(() => (selected.value ? monthKey(year.value, selected.value) : null))
const selectedPeriod = computed(() => periods.value.find((period) => period.month === selected.value) ?? null)
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

async function loadPeriods(keepSelection = true) {
  const current = ++periodsRequest
  loadingPeriods.value = true
  try {
    const result = await attendanceApi.listPeriods(year.value)
    if (current !== periodsRequest) return
    periods.value = result
    periodsError.value = null
    if (!keepSelection || !selected.value) selected.value = defaultPayrollMonth(result)
  } catch (error) {
    if (current !== periodsRequest) return
    periodsError.value = getErrorMessage(error)
    toast.error(periodsError.value)
  } finally {
    if (current === periodsRequest) loadingPeriods.value = false
  }
}

async function loadSummary() {
  const key = selectedKey.value
  if (!key) return
  const current = ++summaryRequest
  loadingSummary.value = true
  summary.value = null
  try {
    const result = await attendanceApi.payrollSummary(key)
    if (current !== summaryRequest) return
    summary.value = result
    summaryError.value = null
  } catch (error) {
    if (current !== summaryRequest) return
    summaryError.value = getErrorMessage(error)
    toast.error(summaryError.value)
  } finally {
    if (current === summaryRequest) loadingSummary.value = false
  }
}

onMounted(() => void loadPeriods(false))
watch(year, () => {
  selected.value = null
  summary.value = null
  void loadPeriods(false)
})
watch(selectedKey, () => void loadSummary())

async function closeMonth(period: PayrollPeriod) {
  const label = monthLabel(monthKey(period.year, period.month))
  const confirmed = await confirm({
    title: `Close ${label}?`,
    description: `This locks punches, corrections and HR edits for ${label} and saves the totals for payroll. You can reopen the month later if something needs fixing.`,
    confirmLabel: 'Close month',
  })
  if (!confirmed) return
  actingMonth.value = period.month
  try {
    await attendanceApi.closePeriod(period.year, period.month)
    toast.success(`${label} is closed`)
    await refreshAfterChange(period.month)
  } catch (error) {
    toast.error(getErrorMessage(error))
    await loadPeriods()
  } finally {
    actingMonth.value = null
  }
}

async function reopenMonth(period: PayrollPeriod) {
  const label = monthLabel(monthKey(period.year, period.month))
  const confirmed = await confirm({
    title: `Reopen ${label}?`,
    description: `People can punch and send corrections for ${label} again, and HR can edit days. Numbers you already exported may change, so close the month again when you are done.`,
    confirmLabel: 'Reopen month',
    destructive: true,
  })
  if (!confirmed) return
  actingMonth.value = period.month
  try {
    await attendanceApi.reopenPeriod(period.year, period.month)
    toast.success(`${label} is open again`)
    await refreshAfterChange(period.month)
  } catch (error) {
    toast.error(getErrorMessage(error))
    await loadPeriods()
  } finally {
    actingMonth.value = null
  }
}

async function refreshAfterChange(month: number) {
  await loadPeriods()
  if (selected.value === month) await loadSummary()
}

async function downloadExport(format: 'csv' | 'xlsx' | 'doc' | 'json') {
  const key = selectedKey.value
  if (!key) return
  downloading.value = true
  try {
    const blob = await attendanceApi.payrollExport(key, format)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `payroll-hours-${key}.${format}`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    downloading.value = false
  }
}

const totals = computed(() => {
  const rows = summary.value?.rows ?? []
  const sum = (pick: (row: PayrollRow) => number) => rows.reduce((total, row) => total + pick(row), 0)
  return {
    workedHours: sum((row) => row.workedHours),
    payableDays: sum((row) => row.payableDays),
    approvedHours: sum((row) => row.timesheetApprovedHours),
    pendingHours: sum((row) => row.timesheetPendingHours),
  }
})
</script>

<template>
  <div class="space-y-4">
    <p class="rounded-md bg-muted px-3 py-2 text-[13px] text-muted-foreground">Close a finished month, then download this file and send it to payroll.</p>

    <div class="flex items-center gap-1.5">
      <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Previous year" :disabled="loadingPeriods" @click="year -= 1"><ChevronLeft /></Button>
      <span class="min-w-16 text-center text-sm font-semibold tabular-nums" aria-live="polite">{{ year }}</span>
      <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Next year" :disabled="loadingPeriods" @click="year += 1"><ChevronRight /></Button>
    </div>

    <div v-if="loadingPeriods && !periods.length" class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      <Skeleton v-for="index in 12" :key="index" class="h-28 rounded-xl" />
    </div>
    <EmptyState v-else-if="periodsError && !periods.length" :icon="CalendarRange" title="Months did not load" :description="periodsError">
      <Button @click="loadPeriods(false)">Try again</Button>
    </EmptyState>
    <div v-else class="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
      <div
        v-for="period in periods"
        :key="period.month"
        :class="cn('flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3 shadow-soft transition', selected === period.month && 'border-primary ring-2 ring-primary/30')"
      >
        <button type="button" class="flex items-start justify-between gap-2 rounded-md text-left focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none pointer-coarse:min-h-10 pointer-coarse:items-center" :aria-pressed="selected === period.month" @click="selectMonth(period.month)">
          <span class="text-sm font-semibold">{{ MONTH_NAMES[period.month - 1] }}</span>
          <Badge :variant="PERIOD_STATE_META[periodState(period)].variant" class="rounded-full">{{ PERIOD_STATE_META[periodState(period)].label }}</Badge>
        </button>

        <p v-if="periodState(period) === 'closed'" class="text-xs text-muted-foreground">
          Closed {{ formatDateTime(period.closedAt) }}<template v-if="period.closedBy"> by {{ period.closedBy.name }}</template>
        </p>
        <p v-else-if="periodState(period) === 'blocked'" class="text-xs text-muted-foreground">
          <template v-if="period.pendingRegularizations">{{ period.pendingRegularizations }} correction request{{ period.pendingRegularizations === 1 ? '' : 's' }} waiting. </template>
          <template v-if="period.pendingLeaveRequests">{{ period.pendingLeaveRequests }} leave request{{ period.pendingLeaveRequests === 1 ? '' : 's' }} waiting. </template>
          <RouterLink :to="{ name: 'attendance-team', query: { tab: period.pendingLeaveRequests && !period.pendingRegularizations ? 'leave' : 'requests' } }" class="font-medium text-primary underline-offset-2 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-10 pointer-coarse:items-center">Decide them</RouterLink>
        </p>
        <p v-else-if="periodState(period) === 'ready'" class="text-xs text-muted-foreground">The month is over and nothing is pending.</p>
        <p v-else class="text-xs text-muted-foreground">The month is not over yet.</p>

        <div class="mt-auto flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="xs" class="pointer-coarse:h-10 pointer-coarse:px-3" @click="selectMonth(period.month)"><Wallet /> View hours</Button>
          <Button v-if="periodState(period) === 'ready'" size="xs" class="pointer-coarse:h-10 pointer-coarse:px-3" :loading="actingMonth === period.month" @click="closeMonth(period)"><Lock /> Close month</Button>
          <Button v-else-if="periodState(period) === 'closed'" variant="outline" size="xs" class="pointer-coarse:h-10 pointer-coarse:px-3" :loading="actingMonth === period.month" @click="reopenMonth(period)"><LockOpen /> Reopen</Button>
        </div>
      </div>
    </div>

    <section v-if="selected" ref="hoursSection" class="scroll-mt-3 space-y-3" aria-labelledby="payroll-heading">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="payroll-heading" class="text-base font-semibold">Payroll hours: {{ monthLabel(selectedKey ?? '') }}</h2>
        <div class="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" class="pointer-coarse:h-10" :loading="downloading" :disabled="!summary" @click="downloadExport('csv')"><Download /> CSV</Button>
          <Button variant="outline" size="sm" class="pointer-coarse:h-10" :loading="downloading" :disabled="!summary" @click="downloadExport('xlsx')"><Download /> Excel</Button>
          <Button variant="outline" size="sm" class="pointer-coarse:h-10" :loading="downloading" :disabled="!summary" @click="downloadExport('doc')"><Download /> Word</Button>
          <Button variant="outline" size="sm" class="pointer-coarse:h-10" :loading="downloading" :disabled="!summary" @click="downloadExport('json')"><Download /> API JSON</Button>
        </div>
      </div>

      <div v-if="summary" :class="cn('flex items-start gap-2 rounded-md px-3 py-2 text-[13px]', summary.closed ? 'bg-success/10 text-success' : 'bg-warning/15 text-amber-800 dark:text-warning')" role="status">
        <component :is="summary.closed ? Lock : AlertTriangle" class="mt-0.5 size-4 shrink-0" />
        <p v-if="summary.closed">These numbers are final. {{ monthLabel(summary.month) }} was closed{{ summary.closedAt ? ` on ${formatDateTime(summary.closedAt)}` : '' }}{{ summary.closedBy ? ` by ${summary.closedBy.name}` : '' }}.</p>
        <p v-else>These numbers are live and can still change until you close the month.</p>
      </div>
      <p v-if="summary && selectedPeriod && !selectedPeriod.closed && selectedPeriod.pendingRegularizations" class="text-xs text-muted-foreground">
        {{ selectedPeriod.pendingRegularizations }} correction request{{ selectedPeriod.pendingRegularizations === 1 ? ' is' : 's are' }} still pending for this month.
      </p>
      <p v-if="summary && selectedPeriod && !selectedPeriod.closed && selectedPeriod.pendingLeaveRequests" class="text-xs text-muted-foreground">
        {{ selectedPeriod.pendingLeaveRequests }} leave request{{ selectedPeriod.pendingLeaveRequests === 1 ? ' is' : 's are' }} still pending for this month.
      </p>

      <div v-if="loadingSummary" class="space-y-2"><Skeleton v-for="index in 4" :key="index" class="h-14 rounded-xl" /></div>
      <EmptyState v-else-if="summaryError" :icon="Wallet" title="Payroll hours did not load" :description="summaryError">
        <Button @click="loadSummary">Try again</Button>
      </EmptyState>
      <EmptyState v-else-if="summary && !summary.rows.length" :icon="Wallet" title="No one to show" description="There are no active members in this organization." />

      <ResponsiveTable v-else-if="summary">
        <template #list>
          <ul class="space-y-2">
            <li v-for="row in summary.rows" :key="row.user.id" class="rounded-xl border bg-card p-3 shadow-soft">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="truncate text-sm font-semibold">{{ row.user.name }}</p>
                  <p class="truncate text-xs text-muted-foreground">{{ row.user.title || row.user.email }}</p>
                </div>
                <div class="text-right">
                  <p class="text-sm font-semibold tabular-nums">{{ formatDays(row.payableDays) }}</p>
                  <p class="text-[11px] text-muted-foreground">payable days</p>
                </div>
              </div>
              <dl class="mt-2 grid grid-cols-3 gap-x-2 gap-y-1.5 text-xs sm:grid-cols-4">
                <div><dt class="text-muted-foreground">Present</dt><dd class="tabular-nums">{{ row.present }}</dd></div>
                <div><dt class="text-muted-foreground">Half days</dt><dd class="tabular-nums">{{ row.halfDay }}</dd></div>
                <div><dt class="text-muted-foreground">Absent</dt><dd class="tabular-nums">{{ row.absent }}</dd></div>
                <div><dt class="text-muted-foreground">Leave</dt><dd class="tabular-nums">{{ row.leave }}</dd></div>
                <div><dt class="text-muted-foreground">Unpaid leave</dt><dd class="tabular-nums">{{ row.unpaidLeave }}</dd></div>
                <div><dt class="text-muted-foreground">Late</dt><dd class="tabular-nums">{{ row.late }}</dd></div>
                <div><dt class="text-muted-foreground">Overtime h</dt><dd class="tabular-nums">{{ formatHours(row.overtimeHours) }}</dd></div>
                <div><dt class="text-muted-foreground">Worked h</dt><dd class="tabular-nums">{{ formatHours(row.workedHours) }}</dd></div>
                <div><dt class="text-muted-foreground">LOP days</dt><dd class="tabular-nums">{{ formatDays(row.lopDays) }}</dd></div>
                <div class="col-span-3 sm:col-span-2"><dt class="text-muted-foreground">Timesheet h (approved / awaiting)</dt><dd class="tabular-nums">{{ formatHours(row.timesheetApprovedHours) }} / {{ formatHours(row.timesheetPendingHours) }}</dd></div>
              </dl>
              <ul v-if="row.warnings.length" class="mt-2 space-y-0.5 text-xs text-amber-700 dark:text-warning">
                <li v-for="warning in row.warnings" :key="warning" class="flex items-start gap-1.5"><AlertTriangle class="mt-0.5 size-3 shrink-0" /> {{ warning }}</li>
              </ul>
            </li>
            <li class="rounded-xl border border-dashed bg-muted/40 p-3 text-xs">
              <p class="font-semibold">Totals for {{ summary.totals.employees }} {{ summary.totals.employees === 1 ? 'person' : 'people' }}</p>
              <p class="mt-1 text-muted-foreground tabular-nums">
                {{ summary.totals.present }} present · {{ summary.totals.halfDay }} half · {{ summary.totals.absent }} absent · {{ summary.totals.leave }} leave ·
                {{ summary.totals.unpaidLeave }} unpaid · {{ summary.totals.late }} late · {{ formatHours(totals.workedHours) }} h worked · {{ formatDays(summary.totals.lopDays) }} LOP days ·
                {{ formatDays(totals.payableDays) }} payable days · {{ summary.totals.withWarnings }} with warnings
              </p>
            </li>
          </ul>
        </template>
        <template #table>
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b text-left text-xs text-muted-foreground">
                <th scope="col" class="px-2 py-2 font-medium">Employee</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Present</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Half days</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Absent</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Leave</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Unpaid leave</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Late</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Overtime h</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Worked h</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">LOP days</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Payable days</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Timesheet h approved</th>
                <th scope="col" class="px-2 py-2 text-right font-medium">Timesheet h awaiting</th>
                <th scope="col" class="px-2 py-2 font-medium">Warnings</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in summary.rows" :key="row.user.id" class="border-b align-top">
                <td class="px-2 py-2">
                  <p class="font-medium">{{ row.user.name }}</p>
                  <p class="text-xs text-muted-foreground">{{ row.user.email }}</p>
                </td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.present }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.halfDay }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.absent }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.leave }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.unpaidLeave }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ row.late }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(row.overtimeHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(row.workedHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatDays(row.lopDays) }}</td>
                <td class="px-2 py-2 text-right font-semibold tabular-nums">{{ formatDays(row.payableDays) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(row.timesheetApprovedHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(row.timesheetPendingHours) }}</td>
                <td class="px-2 py-2 text-xs text-amber-700 dark:text-warning">
                  <p v-for="warning in row.warnings" :key="warning">{{ warning }}</p>
                  <span v-if="!row.warnings.length" class="text-muted-foreground">-</span>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="bg-muted/40 font-semibold">
                <th scope="row" class="px-2 py-2 text-left">Total ({{ summary.totals.employees }})</th>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.present }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.halfDay }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.absent }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.leave }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.unpaidLeave }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ summary.totals.late }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(summary.totals.overtimeHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(totals.workedHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatDays(summary.totals.lopDays) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatDays(totals.payableDays) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(totals.approvedHours) }}</td>
                <td class="px-2 py-2 text-right tabular-nums">{{ formatHours(totals.pendingHours) }}</td>
                <td class="px-2 py-2 text-xs text-muted-foreground">{{ summary.totals.withWarnings }} with warnings</td>
              </tr>
            </tfoot>
          </table>
        </template>
      </ResponsiveTable>
    </section>
  </div>
</template>
