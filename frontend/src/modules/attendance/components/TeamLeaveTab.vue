<script setup lang="ts">
import { Palmtree } from 'lucide-vue-next'
import { onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import FormField from '@/components/common/FormField.vue'
import SegmentedControl, { type SegmentedOption } from '@/components/common/SegmentedControl.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/http'
import { type LeaveRequest, type LeaveStatus, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, leaveRangeLabel } from '../utils'
import LeaveRequestList from './LeaveRequestList.vue'

const props = defineProps<{ currentUserId: string | null; isAdmin?: boolean }>()
const emit = defineEmits<{ decided: [] }>()

const FILTERS: SegmentedOption[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
]

const filter = ref('pending')
const items = ref<LeaveRequest[]>([])
const away = ref<LeaveRequest[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const busyId = ref<string | null>(null)
let request = 0

const rejecting = ref<LeaveRequest | null>(null)
const rejectOpen = ref(false)
const rejectNote = ref('')

function weekBounds() {
  const start = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const end = new Date(start)
  end.setDate(end.getDate() + 13)
  return { from: stamp(start), to: stamp(end) }
}

async function load() {
  const current = ++request
  loading.value = true
  try {
    const { from, to } = weekBounds()
    const [result, upcoming] = await Promise.all([
      attendanceApi.listLeave('team', filter.value === 'all' ? undefined : (filter.value as LeaveStatus)),
      attendanceApi.listAway(from, to),
    ])
    if (current !== request) return
    items.value = result
    away.value = upcoming
    error.value = null
  } catch (failure) {
    if (current !== request) return
    error.value = getErrorMessage(failure)
    toast.error(error.value)
  } finally {
    if (current === request) loading.value = false
  }
}

onMounted(() => void load())
watch(filter, () => void load())

const canDecide = (item: LeaveRequest) => item.userId !== props.currentUserId || Boolean(props.isAdmin)

async function approve(item: LeaveRequest) {
  busyId.value = item.id
  try {
    await attendanceApi.approveLeave(item.id)
    toast.success(`Approved leave for ${item.user?.name ?? 'the person'}`)
    await load()
    emit('decided')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
    await load()
  } finally {
    busyId.value = null
  }
}

function askReject(item: LeaveRequest) {
  rejecting.value = item
  rejectNote.value = ''
  rejectOpen.value = true
}

async function reject() {
  const item = rejecting.value
  if (!item) return
  busyId.value = item.id
  try {
    await attendanceApi.rejectLeave(item.id, rejectNote.value)
    toast.success('Leave request rejected')
    rejectOpen.value = false
    await load()
    emit('decided')
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    busyId.value = null
  }
}

async function cancel(item: LeaveRequest) {
  busyId.value = item.id
  try {
    await attendanceApi.cancelLeave(item.id)
    toast.success('Leave cancelled')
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
  <div class="space-y-4">
    <section v-if="away.length" class="space-y-2" aria-labelledby="away-heading">
      <h3 id="away-heading" class="text-sm font-semibold">Away in the next two weeks</h3>
      <ul class="grid gap-2 sm:grid-cols-2">
        <li v-for="item in away" :key="item.id" class="rounded-xl border bg-card px-3 py-2 text-sm">
          <p class="font-medium">{{ item.user?.name ?? 'Someone' }}</p>
          <p class="text-xs text-muted-foreground">{{ leaveRangeLabel(item.startDate, item.endDate) }} · {{ item.days }} day{{ item.days === 1 ? '' : 's' }}</p>
        </li>
      </ul>
    </section>

    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div class="scrollbar-none -mx-3 max-w-[calc(100%+1.5rem)] overflow-x-auto px-3 max-md:py-0.5 md:mx-0 md:max-w-full md:px-0">
        <SegmentedControl v-model="filter" :options="FILTERS" aria-label="Filter leave by status" class="w-max pointer-coarse:h-11" />
      </div>
    </div>

    <div v-if="loading && !items.length" class="space-y-2"><Skeleton v-for="index in 3" :key="index" class="h-32 rounded-xl" /></div>
    <EmptyState v-else-if="error && !items.length" :icon="Palmtree" title="Leave requests did not load" :description="error">
      <Button @click="load">Try again</Button>
    </EmptyState>
    <EmptyState
      v-else-if="!items.length"
      :icon="Palmtree"
      :title="filter === 'pending' ? 'No leave waiting for you' : 'No leave requests here'"
      :description="filter === 'pending' ? 'When someone asks for leave, it shows up here for you to approve.' : undefined"
    />
    <LeaveRequestList
      v-else
      :items="items"
      mode="team"
      :busy-id="busyId"
      :can-decide="canDecide"
      :class="loading && 'opacity-60'"
      @approve="approve"
      @reject="askReject"
      @cancel="cancel"
    />

    <Dialog :open="rejectOpen" @update:open="(value: boolean) => (rejectOpen = value)">
      <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]">
        <DialogHeader>
          <DialogTitle>Reject this leave?</DialogTitle>
          <DialogDescription>
            {{ rejecting?.user?.name }} · {{ rejecting ? leaveRangeLabel(rejecting.startDate, rejecting.endDate) : '' }}. They will be notified.
          </DialogDescription>
        </DialogHeader>
        <form class="space-y-3" @submit.prevent="reject">
          <FormField label="Note" for="leave-reject-note" optional hint="Tell them why, so they can plan around it.">
            <Textarea id="leave-reject-note" v-model="rejectNote" rows="3" maxlength="500" />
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
