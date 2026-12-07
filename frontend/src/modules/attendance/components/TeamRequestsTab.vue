<script setup lang="ts">
import { Inbox } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import FormField from '@/components/common/FormField.vue'
import SegmentedControl, { type SegmentedOption } from '@/components/common/SegmentedControl.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/http'
import { type Regularization, type RegularizationStatus, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, dayLabel, viewerTimeZone } from '../utils'
import RegularizationList from './RegularizationList.vue'

const props = defineProps<{ currentUserId: string | null }>()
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
const loading = ref(false)
const error = ref<string | null>(null)
const busyId = ref<string | null>(null)
let request = 0

const rejecting = ref<Regularization | null>(null)
const rejectOpen = ref(false)
const rejectNote = ref('')

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await attendanceApi.listRegularizations('team', filter.value === 'all' ? undefined : (filter.value as RegularizationStatus))
    if (current !== request) return
    items.value = result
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

function askReject(item: Regularization) {
  rejecting.value = item
  rejectNote.value = ''
  rejectOpen.value = true
}

async function reject() {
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

    <div v-if="loading && !items.length" class="space-y-2"><Skeleton v-for="index in 3" :key="index" class="h-32 rounded-xl" /></div>
    <EmptyState v-else-if="error && !items.length" :icon="Inbox" title="Requests did not load" :description="error">
      <Button @click="load">Try again</Button>
    </EmptyState>
    <EmptyState
      v-else-if="!items.length"
      :icon="Inbox"
      :title="filter === 'pending' ? 'Nothing waiting for you' : 'No requests here'"
      :description="filter === 'pending' ? 'New correction requests from your team show up here.' : undefined"
    />
    <RegularizationList v-else :items="items" mode="team" :busy-id="busyId" :can-decide="canDecide" :class="loading && 'opacity-60'" @approve="approve" @reject="askReject" />

    <Dialog :open="rejectOpen" @update:open="(value: boolean) => (rejectOpen = value)">
      <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]">
        <DialogHeader>
          <DialogTitle>Reject this request?</DialogTitle>
          <DialogDescription>
            {{ rejecting?.user?.name }} · {{ rejecting ? dayLabel(rejecting.workDate) : '' }}. They will be notified.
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
