<script setup lang="ts">
import { CalendarHeart, CheckCircle2, ClipboardCheck, Clock, Inbox, ListChecks, ListTree } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SegmentedControl, { type SegmentedOption } from '@/components/common/SegmentedControl.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useHrAccess } from '@/lib/hr-access'
import { useAuthStore } from '@/modules/auth/auth.store'
import { canReviewSheet } from '../timesheet-format'
import { timesheetsApi } from '../timesheets.api'
import TimesheetDetailSheet from '../components/TimesheetDetailSheet.vue'
import TimesheetListTab from '../components/TimesheetListTab.vue'
import WeekStatusTab from '../components/WeekStatusTab.vue'

type ReviewTab = 'review' | 'week' | 'all'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { access, load: loadAccess } = useHrAccess()

const ready = ref(false)
const detailId = ref<string | null>(null)
/** Bumped when a sheet is reviewed in the detail panel, so the lists behind it reload. */
const refreshKey = ref(0)
/** Sheets waiting for this reviewer; `null` until known. */
const pending = ref<number | null>(null)

const tabs = computed<SegmentedOption[]>(() => [
  { value: 'review', label: 'To review', icon: Inbox, count: pending.value ?? undefined, badge: true },
  { value: 'week', label: 'Week status', icon: ListChecks },
  { value: 'all', label: 'All timesheets', icon: ListTree },
])

const tab = computed<ReviewTab>({
  get: () => {
    const value = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
    return value === 'week' || value === 'all' ? value : 'review'
  },
  set: (value) => {
    void router.replace({ name: 'timesheets-review', query: value === 'review' ? {} : { tab: value } })
  },
})
const tabModel = computed({ get: () => tab.value, set: (value: string) => (tab.value = value as ReviewTab) })

/** The number behind the "To review" tab and the header badge, when that list is not the one on screen. */
async function loadPending() {
  try {
    const sheets = await timesheetsApi.list({ view: 'team', status: 'submitted' })
    pending.value = sheets.filter((sheet) => canReviewSheet(sheet, auth.user?.id)).length
  } catch {
    // The header badge is a nicety: the lists report their own errors.
  }
}

onMounted(async () => {
  await loadAccess(true)
  ready.value = true
  if (access.value?.reviewer && tab.value !== 'review') void loadPending()
})

// The review list reports its own count; for the other tabs the count is fetched again after a review.
watch(refreshKey, () => {
  if (ready.value && access.value?.reviewer && tab.value !== 'review') void loadPending()
})
watch(tab, (value) => {
  if (value !== 'review' && ready.value && access.value?.reviewer) void loadPending()
})
</script>

<template>
  <PageFrame>
    <PageHeader title="Review timesheets" description="Approve submitted weeks, send them back for changes and see who has not submitted.">
      <template #actions>
        <Button v-if="access?.hr" as-child variant="outline" class="pointer-coarse:h-10">
          <RouterLink :to="{ name: 'attendance-hr', query: { tab: 'holidays' } }"><CalendarHeart /> Holidays &amp; rules</RouterLink>
        </Button>
        <Button as-child variant="outline" class="pointer-coarse:h-10">
          <RouterLink :to="{ name: 'timesheets' }"><Clock /> My timesheet</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <div v-if="!ready" class="space-y-3">
      <Skeleton class="h-8 w-72 max-w-full rounded-md" />
      <Skeleton v-for="index in 3" :key="index" class="h-20 rounded-xl" />
    </div>

    <EmptyState
      v-else-if="!access?.reviewer"
      :icon="ClipboardCheck"
      title="Nothing to review"
      description="You do not lead a team or head a department, so no timesheets come to you."
    >
      <Button as-child variant="outline" class="pointer-coarse:h-10">
        <RouterLink :to="{ name: 'timesheets' }">Go to my timesheet</RouterLink>
      </Button>
    </EmptyState>

    <template v-else>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <!-- The tabs scroll sideways on a narrow screen instead of squeezing their labels onto two lines -->
        <SegmentedControl
          v-model="tabModel"
          :options="tabs"
          aria-label="Timesheet review sections"
          class="max-w-full overflow-x-auto pointer-coarse:h-11 [&>button]:shrink-0 [&>button]:whitespace-nowrap max-sm:[&>button]:px-3"
        />
        <div v-if="pending !== null" class="flex items-center gap-2 sm:ms-auto" aria-live="polite">
          <Badge v-if="pending > 0" variant="warning" class="rounded-full px-2 py-1 text-xs">
            <span class="size-1.5 rounded-full bg-current" aria-hidden="true" /> {{ pending }} waiting for your review
          </Badge>
          <Badge v-else variant="success" class="rounded-full px-2 py-1 text-xs"><CheckCircle2 /> All caught up</Badge>
        </div>
      </div>

      <TimesheetListTab
        v-if="tab === 'review'"
        mode="review"
        :refresh-key="refreshKey"
        @open="(sheet) => (detailId = sheet.id)"
        @counted="(count) => (pending = count)"
        @see-week="tab = 'week'"
      />
      <WeekStatusTab v-else-if="tab === 'week'" :refresh-key="refreshKey" @open="(id) => (detailId = id)" />
      <TimesheetListTab v-else key="all" mode="all" :refresh-key="refreshKey" @open="(sheet) => (detailId = sheet.id)" />
    </template>

    <TimesheetDetailSheet :timesheet-id="detailId" @close="detailId = null" @changed="refreshKey += 1" />
  </PageFrame>
</template>
