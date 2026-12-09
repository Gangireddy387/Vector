<script setup lang="ts">
import { AlertTriangle, Check, Clock, Inbox, X } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import FormField from '@/components/common/FormField.vue'
import SegmentedControl, { type SegmentedOption } from '@/components/common/SegmentedControl.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/http'
import { type LateRequest, type Regularization, type RegularizationStatus, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, dayLabel, formatMinutes, viewerTimeZone } from '../utils'
import RegularizationList from './RegularizationList.vue'

const props = defineProps<{ currentUserId: string | null; isHr?: boolean; isAdmin?: boolean }>()
const emit = defineEmits<{ decided: [] }>()

const FILTERS: SegmentedOption[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
]

const filter = ref('pending')
const items = ref<Regularization[]>([])
const lateRequests = ref<LateRequest[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const busyId = ref<string | null>(null)
let request = 0

const rejecting = ref<Regularization | null>(null)
const rejectingLate = ref<LateRequest | null>(null)
const rejectOpen = ref(false)
const rejectNote = ref('')

async function load() {
  const current = ++request
  loading.value = true
  try {
    const lateFilter = filter.value === 'pending' || filter.value === 'approved' || filter.value === 'rejected' ? filter.value : undefined
    const [result, lates] = await Promise.all([
      attendanceApi.listRegularizations('team', filter.value === 'all' ? undefined : (filter.value as RegularizationStatus)),
      props.isHr && filter.value !== 'cancelled' ? attendanceApi.listLateRequests(lateFilter) : Promise.resolve([]),
    ])
    if (current !== request) return
    items.value = result
    lateRequests.value = lates
    error.value = null
  } catch (failure) {
    if (current !== request) return
    error.value = getErrorMessage(failure)
    toast.error(error.value)
  } finally {
    if (current === request) loading.value = false
  }
}

void load()
watch(filter, () => void load())

const canDecide = (item: Regularization) => item.userId !== props.currentUserId

async function approve(item: Regularization) {
  busyId.value = item.id
  try {
    await attendanceApi.approveRegularization(item.id)
    toast.success(`Approved ${item.user?.name ?? 'the'} request for ${dayLabel(item.workDate)}`)
    await load()
    emit('decided')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
    await load()
  } finally {
    busyId.value = null
  }
}

async function approveLate(item: LateRequest) {
  busyId.value = item.id
  try {
    await attendanceApi.approveLateRequest(item.id)
    toast.success(`Approved late arrival for ${item.user?.name ?? 'employee'} — ${formatMinutes(item.lateMinutes)} added to timesheet`)
    await load()
    emit('decided')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
    await load()
  } finally {
    busyId.value = null
  }
}

function askReject(item: Regularization) {
  rejecting.value = item
  rejectingLate.value = null
  rejectNote.value = ''
  rejectOpen.value = true
}

function askRejectLate(item: LateRequest) {
  rejectingLate.value = item
  rejecting.value = null
  rejectNote.value = ''
  rejectOpen.value = true
}

async function reject() {
  if (rejectingLate.value) {
    const item = rejectingLate.value
    busyId.value = item.id
    try {
      await attendanceApi.rejectLateRequest(item.id, rejectNote.value)
      toast.success('Late request rejected')
      rejectOpen.value = false
      await load()
      emit('decided')
    } catch (failure) {
      toast.error(getErrorMessage(failure))
    } finally {
      busyId.value = null
    }
    return
  }
  const item = rejecting.value
  if (!item) return
  busyId.value = item.id
  try {
    await attendanceApi.rejectRegularization(item.id, rejectNote.value)
    toast.success('Request rejected')
    rejectOpen.value = false
    await load()
    emit('decided')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <!-- Five filters do not fit a 320px phone: the row scrolls sideways instead of running off the screen. -->
      <div class="scrollbar-none -mx-3 max-w-[calc(100%+1.5rem)] overflow-x-auto px-3 max-md:py-0.5 md:mx-0 md:max-w-full md:px-0">
        <SegmentedControl v-model="filter" :options="FILTERS" aria-label="Filter requests by status" class="w-max pointer-coarse:h-11" />
      </div>
      <p class="text-xs text-muted-foreground">Times are shown in your time zone ({{ viewerTimeZone() }}).</p>
    </div>

    <div v-if="isHr && lateRequests.length" class="space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <AlertTriangle class="size-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <h3 class="text-sm font-semibold">Late arrival requests</h3>
          <Badge variant="outline" class="text-[11px] tabular-nums">{{ lateRequests.length }}</Badge>
        </div>
        <p class="text-xs text-muted-foreground">Org Admin &amp; HR only · Approving adds late hours with notes to their timesheet</p>
      </div>
      <div class="space-y-2">
        <div
          v-for="item in lateRequests"
          :key="item.id"
          class="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold">{{ item.user?.name ?? 'Employee' }}</span>
              <span class="text-xs text-muted-foreground">{{ dayLabel(item.workDate) }}</span>
              <Badge variant="outline" class="border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 tabular-nums">
                <Clock class="mr-1 size-3" /> Late {{ formatMinutes(item.lateMinutes) }}
              </Badge>
              <Badge
                v-if="item.lateReasonStatus !== 'pending'"
                variant="outline"
                :class="item.lateReasonStatus === 'approved' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-destructive/30 bg-destructive/10 text-destructive'"
              >
                {{ item.lateReasonStatus === 'approved' ? 'Approved · added to timesheet' : 'Rejected' }}
              </Badge>
            </div>
            <p class="text-sm text-foreground/90">{{ item.lateReason }}</p>
            <p v-if="item.lateReasonReviewNote" class="text-xs text-muted-foreground">Note: {{ item.lateReasonReviewNote }}</p>
          </div>
          <div v-if="item.lateReasonStatus === 'pending' && (item.userId !== currentUserId || isAdmin)" class="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              class="gap-1.5 pointer-coarse:h-10"
              :loading="busyId === item.id"
              :disabled="busyId !== null"
              @click="approveLate(item)"
            >
              <Check class="size-3.5" /> Approve &amp; add to timesheet
            </Button>
            <Button
              size="sm"
              variant="outline"
              class="gap-1 pointer-coarse:h-10"
              :disabled="busyId !== null"
              @click="askRejectLate(item)"
            >
              <X class="size-3.5" /> Reject
            </Button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="loading && !items.length && !lateRequests.length" class="space-y-2"><Skeleton v-for="index in 3" :key="index" class="h-32 rounded-xl" /></div>
    <EmptyState v-else-if="error && !items.length && !lateRequests.length" :icon="Inbox" title="Requests did not load" :description="error">
      <Button @click="load">Try again</Button>
    </EmptyState>
    <EmptyState
      v-else-if="!items.length && !lateRequests.length"
      :icon="Inbox"
      :title="filter === 'pending' ? 'Nothing waiting for you' : 'No requests here'"
      :description="filter === 'pending' ? 'New correction and late arrival requests show up here.' : undefined"
    />
    <RegularizationList v-if="items.length" :items="items" mode="team" :busy-id="busyId" :can-decide="canDecide" :class="loading && 'opacity-60'" @approve="approve" @reject="askReject" />

    <Dialog :open="rejectOpen" @update:open="(value: boolean) => (rejectOpen = value)">
      <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]">
        <DialogHeader>
          <DialogTitle>Reject this request?</DialogTitle>
          <DialogDescription>
            {{ (rejectingLate ?? rejecting)?.user?.name }} · {{ (rejectingLate ?? rejecting) ? dayLabel((rejectingLate ?? rejecting)!.workDate) : '' }}. They will be notified.
          </DialogDescription>
        </DialogHeader>
        <form class="space-y-3" @submit.prevent="reject">
          <FormField label="Note" for="reject-note" optional hint="Tell them why, so they can send a better request.">
            <Textarea id="reject-note" v-model="rejectNote" rows="3" maxlength="500" />
          </FormField>
          <DialogFooter :class="SHEET_FOOTER_ROW">
            <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="rejectOpen = false">Cancel</Button>
            <Button type="submit" variant="destructive" class="pointer-coarse:h-10" :loading="busyId === rejecting?.id">Reject</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
</template>
