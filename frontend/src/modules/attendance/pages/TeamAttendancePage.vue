<script setup lang="ts">
import { ArrowLeft, ClipboardCheck, Lock, Palmtree } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useHrAccess } from '@/lib/hr-access'
import { useAuthStore } from '@/modules/auth/auth.store'
import { type DailyRegister, attendanceApi } from '../attendance.api'
import TeamLeaveTab from '../components/TeamLeaveTab.vue'
import TeamRegisterTab from '../components/TeamRegisterTab.vue'
import TeamRequestsTab from '../components/TeamRequestsTab.vue'
import { pickTab } from '../utils'

const TABS = ['register', 'requests', 'leave'] as const

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { access, loaded, load: loadAccess } = useHrAccess()

const tab = computed({
  get: () => pickTab(route.query.tab, TABS),
  set: (value: string) => void router.replace({ query: { ...route.query, tab: value } }),
})

const scope = ref<DailyRegister['scope'] | null>(null)
const pendingCount = ref(0)
const pendingLeaveCount = ref(0)

async function loadPending() {
  try {
    const [regs, lates, leave] = await Promise.all([
      attendanceApi.listRegularizations('team', 'pending'),
      access.value?.hr ? attendanceApi.listLateRequests('pending') : Promise.resolve([]),
      attendanceApi.listLeave('team', 'pending'),
    ])
    pendingCount.value = regs.length + lates.length
    pendingLeaveCount.value = leave.length
  } catch {
    // The count is a nicety; the tab itself shows any error.
  }
}

onMounted(async () => {
  await loadAccess(true)
  if (access.value?.reviewer) void loadPending()
})

const description = computed(() => {
  if (scope.value === 'all') return 'Everyone in the organization: who is in, who is away, and requests waiting for you.'
  if (scope.value === 'team') return 'The people who report to you: who is in, who is away, and requests waiting for you.'
  return 'Who is in, who is away, and requests waiting for you.'
})
</script>

<template>
  <PageFrame>
    <PageHeader title="Team attendance" :description="description">
      <template #actions>
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" as-child>
          <RouterLink :to="{ name: 'attendance' }"><ArrowLeft /> My attendance</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <Skeleton v-if="!loaded" class="h-64 rounded-2xl" />
    <EmptyState
      v-else-if="!access?.reviewer"
      :icon="Lock"
      title="Only team leads, department heads and HR can open this"
      description="When people report to you, their attendance and correction requests show up here."
    >
      <Button variant="outline" as-child><RouterLink :to="{ name: 'attendance' }">Back to my attendance</RouterLink></Button>
    </EmptyState>
    <template v-else>
      <Tabs v-model="tab">
        <TabsList class="w-full pointer-coarse:h-[3.25rem] sm:w-fit" aria-label="Team attendance sections">
          <TabsTrigger value="register" class="pointer-coarse:h-10">Register</TabsTrigger>
          <TabsTrigger value="requests" class="pointer-coarse:h-10">
            <ClipboardCheck /> Requests
            <span v-if="pendingCount" class="min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">{{ pendingCount }}</span>
          </TabsTrigger>
          <TabsTrigger value="leave" class="pointer-coarse:h-10">
            <Palmtree /> Leave
            <span v-if="pendingLeaveCount" class="min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">{{ pendingLeaveCount }}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <TeamRegisterTab v-if="tab === 'register'" :can-edit="Boolean(access?.hr)" @loaded="(value) => (scope = value)" />
      <TeamLeaveTab v-else-if="tab === 'leave'" :current-user-id="auth.user?.id ?? null" :is-admin="Boolean(access?.admin)" @decided="loadPending" />
      <TeamRequestsTab v-else :current-user-id="auth.user?.id ?? null" :is-hr="Boolean(access?.hr)" :is-admin="Boolean(access?.admin)" @decided="loadPending" />
    </template>
  </PageFrame>
</template>
