<script setup lang="ts">
import { Clock3 } from 'lucide-vue-next'
import { computed } from 'vue'
import { cn } from '@/lib/utils'
import type { CalendarDay, DayStatus } from '../attendance.api'
import { holidayVisualFor } from '../holiday-icons'
import { LEGEND_STATUSES, STATUS_META, dayLabel, leadingBlanks, timeRange } from '../utils'

/**
 * One month of days, colour-coded by status. Weeks start on Monday.
 * `selectable(day)` decides which days are buttons; picking one emits `select`.
 */
const props = defineProps<{
  days: CalendarDay[]
  today: string
  timeZone?: string
  selectable?: (day: CalendarDay) => boolean
  selectedDate?: string | null
}>()
const emit = defineEmits<{ select: [day: CalendarDay] }>()

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const blanks = computed(() => leadingBlanks(props.days[0]?.weekday ?? 1))

const isSelectable = (day: CalendarDay) => Boolean(props.selectable?.(day))

function describe(day: CalendarDay) {
  const parts = [dayLabel(day.date), STATUS_META[day.status].label]
  if (day.holiday) parts.push(day.holiday.name)
  if (day.record?.checkInAt) parts.push(timeRange(day.record.checkInAt, day.record.checkOutAt, props.timeZone))
  if (day.record && day.record.lateMinutes > 0) parts.push('late')
  if (day.pendingRegularization) parts.push('correction request pending')
  if (day.pendingLeave) parts.push('leave request pending')
  return parts.join(', ')
}

const dayNumber = (date: string) => Number(date.slice(8, 10))

/** What a phone-sized cell shows under the day number, where the full label does not fit. Colour alone is not enough. */
const SHORT: Partial<Record<DayStatus, string>> = {
  present: 'P',
  half_day: 'HD',
  absent: 'A',
  leave: 'L',
  unpaid_leave: 'UL',
  in_progress: 'In',
  missed_punch: 'MP',
  holiday: 'Hol',
  weekly_off: 'Off',
}
</script>

<template>
  <div class="space-y-3">
    <div class="grid grid-cols-7 gap-1 sm:gap-1.5">
      <div
        v-for="weekday in WEEKDAYS"
        :key="weekday"
        class="pb-1 text-center text-[10px] font-semibold tracking-wide text-muted-foreground uppercase sm:text-[11px]"
      >
        {{ weekday }}
      </div>
      <div v-for="index in blanks" :key="`blank-${index}`" aria-hidden="true" />

      <component
        :is="isSelectable(day) ? 'button' : 'div'"
        v-for="day in days"
        :key="day.date"
        :type="isSelectable(day) ? 'button' : undefined"
        :title="describe(day)"
        :aria-label="describe(day)"
        :class="
          cn(
            'relative flex min-h-[3.25rem] min-w-0 flex-col items-start justify-between overflow-hidden rounded-lg border p-1.5 text-left transition sm:min-h-[5rem] sm:rounded-xl sm:p-2',
            STATUS_META[day.status].cell,
            isSelectable(day) &&
              'cursor-pointer hover:-translate-y-px hover:shadow-soft focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none',
            day.date === today && 'ring-2 ring-primary/70 ring-offset-1 ring-offset-card',
            selectedDate === day.date && 'ring-2 ring-foreground/80',
          )
        "
        @click="isSelectable(day) && emit('select', day)"
      >
        <span class="flex w-full items-center justify-between gap-1">
          <span
            :class="[
              'inline-flex items-center justify-center text-xs leading-none font-semibold tabular-nums sm:text-[13px]',
              day.date === today && 'size-5 rounded-full bg-primary text-[11px] text-primary-foreground sm:size-6 sm:text-xs',
            ]"
          >
            {{ dayNumber(day.date) }}
          </span>
          <span v-if="day.pendingRegularization" class="flex items-center text-amber-600 dark:text-warning" title="Correction request pending">
            <Clock3 class="size-3.5" />
            <span class="sr-only">Correction request pending</span>
          </span>
          <span v-else-if="day.pendingLeave" class="flex items-center text-sky-600 dark:text-sky-400" title="Leave request pending">
            <Clock3 class="size-3.5" />
            <span class="sr-only">Leave request pending</span>
          </span>
          <component
            :is="holidayVisualFor(day.holiday.name).icon"
            v-else-if="day.holiday"
            class="hidden size-3.5 shrink-0 opacity-75 sm:block"
            aria-hidden="true"
          />
        </span>
        <span class="hidden w-full min-w-0 space-y-0.5 sm:block">
          <span v-if="day.holiday" class="block truncate text-[11px] leading-tight font-semibold">{{ day.holiday.name }}</span>
          <span v-else class="block truncate text-[11px] leading-tight font-medium">{{ STATUS_META[day.status].label }}</span>
          <span v-if="day.record?.checkInAt" class="block truncate text-[10px] leading-tight tabular-nums opacity-75">
            {{ timeRange(day.record.checkInAt, day.record.checkOutAt, timeZone) }}
          </span>
        </span>
        <span v-if="SHORT[day.status]" class="text-[9px] leading-none font-semibold tracking-tight sm:hidden" aria-hidden="true">{{ SHORT[day.status] }}</span>
        <span v-if="day.record && day.record.lateMinutes > 0" class="absolute right-1 bottom-1 size-1.5 rounded-full bg-amber-500 sm:hidden" aria-hidden="true" />
      </component>
    </div>

    <ul class="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground" aria-label="Legend">
      <li v-for="status in LEGEND_STATUSES" :key="status" class="flex items-center gap-1.5">
        <span :class="cn('size-2.5 rounded-full', STATUS_META[status].dot)" aria-hidden="true" />
        <span>{{ STATUS_META[status].label }}<span v-if="SHORT[status]" class="sm:hidden" aria-hidden="true"> ({{ SHORT[status] }})</span></span>
      </li>
      <li class="flex items-center gap-1.5">
        <Clock3 class="size-3 text-amber-600 dark:text-warning" aria-hidden="true" />
        Request pending
      </li>
    </ul>
  </div>
</template>
