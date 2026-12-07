<script setup lang="ts">
import { ArrowLeft, CalendarHeart, Lock, Settings2, Wallet } from 'lucide-vue-next'
import { computed, onMounted } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useHrAccess } from '@/lib/hr-access'
import HrHolidaysTab from '../components/HrHolidaysTab.vue'
import HrPayrollTab from '../components/HrPayrollTab.vue'
import HrRulesTab from '../components/HrRulesTab.vue'
import { pickTab } from '../utils'

const TABS = ['payroll', 'rules', 'holidays'] as const

const route = useRoute()
const router = useRouter()
const { access, loaded, load } = useHrAccess()

const tab = computed({
  get: () => pickTab(route.query.tab, TABS),
  set: (value: string) => void router.replace({ query: { ...route.query, tab: value } }),
})

onMounted(() => load(true))
</script>

<template>
  <PageFrame>
    <PageHeader title="Attendance for payroll" description="Close months, send hours to payroll, and set the working rules and holidays.">
      <template #actions>
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" as-child>
          <RouterLink :to="{ name: 'attendance' }"><ArrowLeft /> My attendance</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <Skeleton v-if="!loaded" class="h-64 rounded-2xl" />
    <EmptyState v-else-if="!access?.hr" :icon="Lock" title="Only HR can open this" description="Ask an organization admin or someone with the HR permission if you need access.">
      <Button variant="outline" as-child><RouterLink :to="{ name: 'attendance' }">Back to my attendance</RouterLink></Button>
    </EmptyState>
    <template v-else>
      <Tabs v-model="tab">
        <TabsList class="w-full pointer-coarse:h-[3.25rem] sm:w-fit" aria-label="HR sections">
          <TabsTrigger value="payroll" class="pointer-coarse:h-10"><Wallet /> <span class="max-sm:hidden">Month close &amp; payroll</span><span class="sm:hidden">Payroll</span></TabsTrigger>
          <TabsTrigger value="rules" class="pointer-coarse:h-10"><Settings2 /> <span class="max-sm:hidden">Working rules</span><span class="sm:hidden">Rules</span></TabsTrigger>
          <TabsTrigger value="holidays" class="pointer-coarse:h-10"><CalendarHeart /> Holidays</TabsTrigger>
        </TabsList>
      </Tabs>

      <HrPayrollTab v-if="tab === 'payroll'" />
      <HrRulesTab v-else-if="tab === 'rules'" />
      <HrHolidaysTab v-else />
    </template>
  </PageFrame>
</template>
