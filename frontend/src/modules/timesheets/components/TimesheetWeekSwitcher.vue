<script setup lang="ts">
import { format, parseISO } from 'date-fns'
import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { computed } from 'vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { addDaysToDate, mondayOf } from '../timesheet-format'
import { EMPLOYEE_STATUS_LABEL, STATUS_VARIANT } from '../timesheet-status'
import type { BoardStatus } from '../timesheets.api'

/**
 * A card with the week ("Mon 1 Dec – Sun 7 Dec 2026"), previous / next buttons, "This week" and, when `status` is
 * given, the state of the sheet. Monday-based weeks; weeks that have not started cannot be opened. The default slot
 * adds more to the end of the card (a due-date badge, a reminder button).
 */
const props = defineProps<{
  weekStart: string
  /** Today's date (`YYYY-MM-DD`) in the person's time zone; decides which week is "this week". */
  today: string
  disabled?: boolean
  /** Shows the status badge at the end; `null` means nothing was started. Leave out to hide the badge. */
  status?: BoardStatus | null
}>()
const emit = defineEmits<{ change: [weekStart: string] }>()

const currentWeek = computed(() => mondayOf(props.today))
const isCurrent = computed(() => props.weekStart >= currentWeek.value)

const range = computed(() => {
  const start = parseISO(props.weekStart)
  const end = parseISO(addDaysToDate(props.weekStart, 6))
  const sameYear = start.getFullYear() === end.getFullYear()
  return `${format(start, sameYear ? 'EEE d MMM' : 'EEE d MMM yyyy')} – ${format(end, 'EEE d MMM yyyy')}`
})
const shownStatus = computed<BoardStatus>(() => props.status ?? 'missing')
</script>

<template>
  <!-- A phone: previous | week | next on the first line, the actions under it; from `sm` one wrapping row -->
  <div
    class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 rounded-xl border border-border/70 bg-card px-3 py-2.5 shadow-soft sm:flex sm:flex-wrap sm:gap-x-1 sm:gap-y-2"
  >
    <Button
      variant="outline"
      size="icon-sm"
      class="col-start-1 row-start-1 pointer-coarse:size-10"
      aria-label="Previous week"
      :disabled="disabled"
      @click="emit('change', addDaysToDate(weekStart, -7))"
    >
      <ChevronLeft />
    </Button>
    <Button
      variant="outline"
      size="icon-sm"
      class="col-start-3 row-start-1 pointer-coarse:size-10 sm:me-2"
      aria-label="Next week"
      :disabled="disabled || isCurrent"
      @click="emit('change', addDaysToDate(weekStart, 7))"
    >
      <ChevronRight />
    </Button>
    <div class="col-start-2 row-start-1 min-w-0 max-sm:text-center sm:me-1">
      <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Week</p>
      <p class="text-sm font-semibold tabular-nums sm:text-base" aria-live="polite">{{ range }}</p>
    </div>
    <div class="col-span-3 row-start-2 flex flex-wrap items-center gap-2 max-sm:justify-end sm:ms-auto">
      <slot />
      <Button variant="outline" size="sm" class="pointer-coarse:h-10" :disabled="disabled || isCurrent" @click="emit('change', currentWeek)">
        <CalendarClock /> This week
      </Button>
      <Badge v-if="status !== undefined" :variant="STATUS_VARIANT[shownStatus]" class="rounded-full">{{ EMPLOYEE_STATUS_LABEL[shownStatus] }}</Badge>
    </div>
  </div>
</template>