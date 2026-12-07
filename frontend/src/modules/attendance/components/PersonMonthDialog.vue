<script setup lang="ts">
import { Lock } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/lib/http'
import type { UserSummary } from '@/types/models'
import { type CalendarDay, type CalendarMonth, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG_PLAIN, canEditDay, zoneDiffers } from '../utils'
import AttendanceCalendar from './AttendanceCalendar.vue'
import EditDayDialog from './EditDayDialog.vue'
import MonthNav from './MonthNav.vue'
import MonthSummaryTiles from './MonthSummaryTiles.vue'

/** One person's month, read-only; HR can pick a day to edit it. */
const props = defineProps<{ open: boolean; user: UserSummary | null; initialMonth: string; currentMonth: string; canEdit: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; changed: [] }>()

const month = ref(props.initialMonth)
const calendar = ref<CalendarMonth | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
let request = 0

const editing = ref<CalendarDay | null>(null)
const editOpen = ref(false)

async function load() {
  if (!props.user || !month.value) return
  const current = ++request
  loading.value = true
  try {
    const result = await attendanceApi.calendar(month.value, props.user.id)
    if (current !== request) return
    calendar.value = result
    error.value = null
  } catch (failure) {
    if (current !== request) return
    error.value = getErrorMessage(failure)
    toast.error(error.value)
  } finally {
    if (current === request) loading.value = false
  }
}

watch(
  () => [props.open, props.user?.id] as const,
  ([open]) => {
    if (!open) return
    month.value = props.initialMonth
    calendar.value = null
    error.value = null
    void load()
  },
  { immediate: true },
)
watch(month, () => props.open && void load())

const selectable = (day: CalendarDay) => props.canEdit && !calendar.value?.periodClosed && canEditDay(day, calendar.value?.today ?? day.date)
/** The person's own zone; punch times are shown in it, and labelled when it is not the viewer's zone. */
const zone = computed(() => calendar.value?.timeZone)
const zoneNote = computed(() => (zone.value && zoneDiffers(zone.value) ? zone.value : null))

function pick(day: CalendarDay) {
  editing.value = day
  editOpen.value = true
}

function saved() {
  void load()
  emit('changed')
}
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => emit('update:open', value)">
    <DialogContent :class="['sm:max-w-[min(48rem,calc(100%-2rem))]', SHEET_DIALOG_PLAIN]">
      <DialogHeader class="pr-8 pointer-coarse:pr-10">
        <DialogTitle class="flex items-center gap-2.5">
          <UserAvatar v-if="user" :user="user" size="md" class="shrink-0" />
          <span class="min-w-0 truncate">{{ user?.name }}</span>
          <Badge v-if="calendar?.periodClosed" variant="secondary" class="rounded-full"><Lock /> Closed</Badge>
        </DialogTitle>
        <DialogDescription>
          {{ canEdit ? 'Select a day to edit it.' : 'Their month at a glance.' }}
          <template v-if="zoneNote"> Times in {{ zoneNote }} (their time zone).</template>
        </DialogDescription>
      </DialogHeader>

      <!-- On a phone the calendar comes first: that is what you open this for, and the twelve tiles would otherwise push it a screen down. -->
      <div class="flex min-w-0 flex-col gap-3">
        <MonthNav v-model="month" :current-month="currentMonth" :disabled="loading" />
        <template v-if="calendar">
          <MonthSummaryTiles :summary="calendar.summary" class="max-sm:order-2" />
          <div class="max-sm:order-1 max-sm:-mx-2">
            <AttendanceCalendar :days="calendar.days" :today="calendar.today" :time-zone="calendar.timeZone" :selectable="selectable" @select="pick" />
          </div>
          <p v-if="canEdit && calendar.periodClosed" class="text-xs text-muted-foreground max-sm:order-3">This month is closed. Reopen it from the HR page to change a day.</p>
        </template>
        <div v-else-if="loading" class="space-y-3">
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3"><Skeleton v-for="index in 6" :key="index" class="h-20 rounded-xl" /></div>
          <Skeleton class="h-64 rounded-xl" />
        </div>
        <EmptyState v-else title="This month did not load" :description="error ?? undefined">
          <Button @click="load">Try again</Button>
        </EmptyState>
      </div>
    </DialogContent>
  </Dialog>

  <EditDayDialog v-model:open="editOpen" :user="user" :time-zone="calendar?.timeZone" :date="editing?.date ?? ''" :record="editing?.record ?? null" @saved="saved" />
</template>
