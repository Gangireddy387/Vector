<script setup lang="ts">
import { CalendarClock, ClipboardCheck, Lock, Palmtree, Settings2, Users } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import { useHrAccess } from '@/lib/hr-access'
import {
  type CalendarDay,
  type CalendarMonth,
  type LeaveBalance,
  type LeaveRequest,
  type Regularization,
  type TodayState,
  type WorkMode,
  attendanceApi,
} from '../attendance.api'
import AttendanceCalendar from '../components/AttendanceCalendar.vue'
import LeaveRequestDialog from '../components/LeaveRequestDialog.vue'
import LeaveRequestList from '../components/LeaveRequestList.vue'
import MonthNav from '../components/MonthNav.vue'
import MonthSummaryTiles from '../components/MonthSummaryTiles.vue'
import PunchCard from '../components/PunchCard.vue'
import RegularizationDialog from '../components/RegularizationDialog.vue'
import RegularizationList from '../components/RegularizationList.vue'
import { canRequestCorrection, monthOf } from '../utils'

const { access, load: loadAccess } = useHrAccess()
const confirm = useConfirm()

const today = ref<TodayState | null>(null)
const todayError = ref<string | null>(null)
const loadingToday = ref(true)
const punching = ref(false)

const month = ref('')
const calendar = ref<CalendarMonth | null>(null)
const calendarError = ref<string | null>(null)
const loadingCalendar = ref(false)
let calendarRequest = 0

const requests = ref<Regularization[]>([])
const requestsError = ref<string | null>(null)
const loadingRequests = ref(false)
const cancellingId = ref<string | null>(null)

const leaveItems = ref<LeaveRequest[]>([])
const leaveError = ref<string | null>(null)
const loadingLeave = ref(false)
const leaveBalance = ref<LeaveBalance | null>(null)
const leaveOpen = ref(false)
const cancellingLeaveId = ref<string | null>(null)

const correcting = ref<CalendarDay | null>(null)
const correctionOpen = ref(false)

const currentMonth = computed(() => (today.value ? monthOf(today.value.date) : ''))
const rules = computed(() => calendar.value?.settings ?? today.value?.settings ?? null)

async function loadToday() {
  try {
    today.value = await attendanceApi.today()
    todayError.value = null
    if (!month.value) month.value = monthOf(today.value.date)
  } catch (error) {
    todayError.value = getErrorMessage(error)
    if (!today.value) toast.error(todayError.value)
  } finally {
    loadingToday.value = false
  }
}

async function loadCalendar() {
  if (!month.value) return
  const request = ++calendarRequest
  loadingCalendar.value = true
  try {
    const result = await attendanceApi.calendar(month.value)
    if (request !== calendarRequest) return
    calendar.value = result
    calendarError.value = null
  } catch (error) {
    if (request !== calendarRequest) return
    calendarError.value = getErrorMessage(error)
    toast.error(calendarError.value)
  } finally {
    if (request === calendarRequest) loadingCalendar.value = false
  }
}

async function loadRequests() {
  loadingRequests.value = true
  try {
    requests.value = await attendanceApi.listRegularizations('mine')
    requestsError.value = null
  } catch (error) {
    requestsError.value = getErrorMessage(error)
  } finally {
    loadingRequests.value = false
  }
}

async function loadLeave() {
  loadingLeave.value = true
  try {
    const year = today.value ? Number(today.value.date.slice(0, 4)) : new Date().getFullYear()
    const [items, balance] = await Promise.all([attendanceApi.listLeave('mine'), attendanceApi.leaveBalance(year)])
    leaveItems.value = items
    leaveBalance.value = balance
    leaveError.value = null
  } catch (error) {
    leaveError.value = getErrorMessage(error)
  } finally {
    loadingLeave.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadToday(), loadCalendar(), loadRequests(), loadLeave()])
}

onMounted(async () => {
  void loadAccess(true)
  await loadToday()
  await Promise.all([loadCalendar(), loadRequests(), loadLeave()])
})

watch(month, (_value, previous) => {
  if (previous) void loadCalendar()
})

/** Best-effort browser GPS capture for punch-in/out; never blocks punching if denied or unavailable. */
function captureLocation(): Promise<{ lat: number; lng: number; accuracy?: number } | undefined> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : undefined,
        }),
      () => resolve(undefined),
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 },
    )
  })
}

/** Saves the reason for being late, then refreshes today so the prompt goes away. */
const savingReason = ref(false)
async function submitLateReason(reason: string) {
  savingReason.value = true
  try {
    await attendanceApi.submitLateReason(reason)
    toast.success('Thanks. Your lead and HR have been told why.')
    await loadToday()
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    savingReason.value = false
  }
}

async function punchIn(workMode: WorkMode) {
  punching.value = true
  try {
    const location = await captureLocation()
    await attendanceApi.punchIn(workMode, location)
    toast.success('Checked in')
    await Promise.all([loadToday(), loadCalendar()])
  } catch (error) {
    toast.error(getErrorMessage(error))
    await loadToday()
  } finally {
    punching.value = false
  }
}

async function punchOut() {
  punching.value = true
  try {
    const location = await captureLocation()
    await attendanceApi.punchOut(location)
    toast.success('Checked out')
    await Promise.all([loadToday(), loadCalendar()])
  } catch (error) {
    toast.error(getErrorMessage(error))
    await loadToday()
  } finally {
    punching.value = false
  }
}

const canCorrect = (day: CalendarDay) =>
  Boolean(today.value) &&
  canRequestCorrection(day, {
    today: today.value!.date,
    periodClosed: Boolean(calendar.value?.periodClosed),
    windowDays: rules.value?.regularizationWindowDays,
  })

function openCorrection(day: CalendarDay) {
  correcting.value = day
  correctionOpen.value = true
}

async function cancelRequest(item: Regularization) {
  const confirmed = await confirm({
    title: 'Cancel this request?',
    description: 'Your team lead will no longer see it. You can send a new one later.',
    confirmLabel: 'Cancel request',
    cancelLabel: 'Keep it',
    destructive: true,
  })
  if (!confirmed) return
  cancellingId.value = item.id
  try {
    await attendanceApi.cancelRegularization(item.id)
    toast.success('Request cancelled')
    await Promise.all([loadRequests(), loadCalendar()])
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    cancellingId.value = null
  }
}

const afterCorrection = () => Promise.all([loadCalendar(), loadRequests()])
const afterLeave = () => Promise.all([loadCalendar(), loadLeave()])

const pendingCount = computed(() => requests.value.filter((item) => item.status === 'pending').length)
const pendingLeaveCount = computed(() => leaveItems.value.filter((item) => item.status === 'pending').length)
const canCancelApprovedLeave = (item: LeaveRequest) => Boolean(today.value && item.startDate > today.value.date)

async function cancelLeave(item: LeaveRequest) {
  const confirmed = await confirm({
    title: item.status === 'approved' ? 'Cancel this leave?' : 'Cancel this leave request?',
    description:
      item.status === 'approved'
        ? 'Those days will no longer be marked as leave, and the paid days go back to your balance.'
        : 'Your team lead will no longer see it. You can send a new one later.',
    confirmLabel: item.status === 'approved' ? 'Cancel leave' : 'Cancel request',
    cancelLabel: 'Keep it',
    destructive: true,
  })
  if (!confirmed) return
  cancellingLeaveId.value = item.id
  try {
    await attendanceApi.cancelLeave(item.id)
    toast.success(item.status === 'approved' ? 'Leave cancelled' : 'Request cancelled')
    await afterLeave()
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    cancellingLeaveId.value = null
  }
}
</script>

<template>
  <PageFrame>
    <PageHeader title="Attendance" description="Check in and out, see your month, ask for leave, and request corrections.">
      <template #actions>
        <Button size="sm" class="pointer-coarse:h-10" @click="leaveOpen = true"><Palmtree /> Ask for leave</Button>
        <Button v-if="access?.reviewer" variant="outline" size="sm" class="pointer-coarse:h-10" as-child>
          <RouterLink :to="{ name: 'attendance-team' }"><Users /> Team attendance</RouterLink>
        </Button>
        <Button v-if="access?.hr" variant="outline" size="sm" class="pointer-coarse:h-10" as-child>
          <RouterLink :to="{ name: 'attendance-hr' }"><Settings2 /> HR and payroll</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <Skeleton v-if="loadingToday && !today" class="h-44 rounded-2xl" />
    <EmptyState v-else-if="!today" :icon="CalendarClock" title="Attendance did not load" :description="todayError ?? undefined">
      <Button @click="refreshAll">Try again</Button>
    </EmptyState>
    <PunchCard
      v-else
      :today="today"
      :busy="punching"
      :saving-reason="savingReason"
      @punch-in="punchIn"
      @punch-out="punchOut"
      @late-reason="submitLateReason"
    />

    <section v-if="today && leaveBalance" class="grid grid-cols-3 gap-2" aria-label="Paid leave balance">
      <Card class="p-3">
        <p class="text-xs text-muted-foreground">Paid leave left</p>
        <p class="text-lg font-semibold tabular-nums">{{ leaveBalance.remaining }}</p>
      </Card>
      <Card class="p-3">
        <p class="text-xs text-muted-foreground">Used or pending</p>
        <p class="text-lg font-semibold tabular-nums">{{ leaveBalance.used }}</p>
      </Card>
      <Card class="p-3">
        <p class="text-xs text-muted-foreground">This year</p>
        <p class="text-lg font-semibold tabular-nums">{{ leaveBalance.entitlement }}</p>
      </Card>
    </section>

    <section v-if="today" class="space-y-3" aria-labelledby="month-heading">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <h2 id="month-heading" class="text-base font-semibold">This month</h2>
          <Badge v-if="calendar?.periodClosed" variant="secondary" class="rounded-full"><Lock /> Closed</Badge>
        </div>
        <MonthNav v-if="month" v-model="month" :current-month="currentMonth" :disabled="loadingCalendar" />
      </div>

      <template v-if="calendar">
        <MonthSummaryTiles :summary="calendar.summary" />
        <!-- On a phone the calendar runs edge to edge so each of the seven columns is at least a finger wide. -->
        <Card class="p-3 max-md:-mx-3 max-md:rounded-none max-md:border-x-0 max-md:px-2 sm:p-4" :aria-busy="loadingCalendar">
          <AttendanceCalendar :days="calendar.days" :today="calendar.today" :time-zone="today.timeZone" :selectable="canCorrect" @select="openCorrection" />
          <p class="text-xs text-muted-foreground">
            <template v-if="calendar.periodClosed">HR has closed this month, so it cannot be corrected.</template>
            <template v-else>Select a day to ask for a correction, for example when you forgot to check out.</template>
          </p>
        </Card>
      </template>
      <div v-else-if="loadingCalendar" class="space-y-3">
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"><Skeleton v-for="index in 8" :key="index" class="h-20 rounded-xl" /></div>
        <Skeleton class="h-80 rounded-2xl" />
      </div>
      <EmptyState v-else :icon="CalendarClock" title="This month did not load" :description="calendarError ?? undefined">
        <Button @click="loadCalendar">Try again</Button>
      </EmptyState>
    </section>

    <section v-if="today" class="space-y-3" aria-labelledby="leave-heading">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <h2 id="leave-heading" class="text-base font-semibold">My leave</h2>
          <Badge v-if="pendingLeaveCount" variant="warning" class="rounded-full">{{ pendingLeaveCount }} pending</Badge>
        </div>
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" @click="leaveOpen = true">Ask for leave</Button>
      </div>
      <Skeleton v-if="loadingLeave && !leaveItems.length" class="h-24 rounded-xl" />
      <EmptyState v-else-if="leaveError && !leaveItems.length" :icon="Palmtree" title="Leave did not load" :description="leaveError">
        <Button @click="loadLeave">Try again</Button>
      </EmptyState>
      <EmptyState
        v-else-if="!leaveItems.length"
        :icon="Palmtree"
        title="No leave requests"
        description="Ask for paid or unpaid leave. Weekends and holidays are not counted."
        class="rounded-xl border border-dashed py-8"
      />
      <LeaveRequestList
        v-else
        :items="leaveItems"
        mode="mine"
        :busy-id="cancellingLeaveId"
        :can-cancel-approved="canCancelApprovedLeave"
        @cancel="cancelLeave"
      />
    </section>

    <section v-if="today" class="space-y-3" aria-labelledby="requests-heading">
      <div class="flex items-center gap-2">
        <h2 id="requests-heading" class="text-base font-semibold">My requests</h2>
        <Badge v-if="pendingCount" variant="warning" class="rounded-full">{{ pendingCount }} pending</Badge>
      </div>
      <Skeleton v-if="loadingRequests && !requests.length" class="h-24 rounded-xl" />
      <EmptyState v-else-if="requestsError && !requests.length" :icon="ClipboardCheck" title="Requests did not load" :description="requestsError">
        <Button @click="loadRequests">Try again</Button>
      </EmptyState>
      <EmptyState
        v-else-if="!requests.length"
        :icon="ClipboardCheck"
        title="No correction requests"
        description="If you forgot to check in or out, select that day in the calendar and ask for a correction."
        class="rounded-xl border border-dashed py-8"
      />
      <RegularizationList v-else :items="requests" mode="mine" :time-zone="today.timeZone" :busy-id="cancellingId" @cancel="cancelRequest" />
    </section>

    <RegularizationDialog
      v-model:open="correctionOpen"
      :day="correcting"
      :settings="rules"
      :time-zone="today?.timeZone"
      @saved="afterCorrection"
    />
    <LeaveRequestDialog v-model:open="leaveOpen" :default-date="today?.date" @saved="afterLeave" />
  </PageFrame>
</template>
