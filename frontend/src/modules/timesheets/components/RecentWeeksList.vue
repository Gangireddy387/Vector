<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/lib/http'
import { formatWeekRange, formatHoursMinutes } from '../timesheet-format'
import { type Timesheet, timesheetsApi } from '../timesheets.api'
import TimesheetStatusBadge from './TimesheetStatusBadge.vue'

const props = defineProps<{
  /** The week open on the page, shown as selected. */
  selectedWeek: string
  /** Changes whenever a sheet was saved, so the list reloads. */
  refreshKey: number
}>()
const emit = defineEmits<{ open: [weekStart: string] }>()

const sheets = ref<Timesheet[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

const recent = computed(() => [...sheets.value].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 8))

async function load() {
  loading.value = true
  error.value = null
  try {
    sheets.value = await timesheetsApi.list({ view: 'mine' })
  } catch (caught) {
    error.value = getErrorMessage(caught)
  } finally {
    loading.value = false
  }
}

watch(() => props.refreshKey, load, { immediate: true })
</script>

<template>
  <div>
    <div v-if="loading && !sheets.length" class="space-y-2 px-4 pb-4">
      <Skeleton v-for="index in 3" :key="index" class="h-10 rounded-lg" />
    </div>
    <p v-else-if="error && !sheets.length" class="px-4 pb-4 text-[13px] text-muted-foreground">
      {{ error }}
      <button type="button" class="text-primary underline-offset-4 hover:underline" @click="load">Try again</button>
    </p>
    <p v-else-if="!recent.length" class="px-4 pb-4 text-[13px] text-muted-foreground">Weeks you save or submit show up here.</p>
    <ul v-else class="divide-y divide-border/60 border-t border-border/60">
      <li v-for="sheet in recent" :key="sheet.id">
        <button
          type="button"
          :class="[
            'flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none focus-visible:ring-inset',
            sheet.weekStart === selectedWeek && 'bg-primary/5',
          ]"
          :aria-current="sheet.weekStart === selectedWeek ? 'true' : undefined"
          @click="emit('open', sheet.weekStart)"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-medium tabular-nums">{{ formatWeekRange(sheet.weekStart) }}</span>
            <span class="block text-xs text-muted-foreground tabular-nums">{{ formatHoursMinutes(sheet.totalMinutes) }}</span>
          </span>
          <TimesheetStatusBadge :status="sheet.status" />
        </button>
      </li>
    </ul>
  </div>
</template>
