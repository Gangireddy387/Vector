<script setup lang="ts">
import { Fingerprint, Plus } from 'lucide-vue-next'
import { computed } from 'vue'
import { holidayVisualFor } from '@/modules/attendance/holiday-icons'
import { type EntryDraft, OVERLAP_ISSUE, draftMinutes, formatDurationInput, formatHoursMinutes, isDayLocked } from '../timesheet-format'
import { type DayInfo, type StateTone, dayState, dayTile, dayTimeline, localTime, overlappingDraftKeys } from '../timesheet-grid'
import TimesheetEntryRow from './TimesheetEntryRow.vue'

/**
 * One day of a timesheet: a date tile with what the day is (weekly off, holiday, punched times), its activities as
 * compact rows, a thin timeline of the day, and the day total against the hours expected.
 *
 * Used editable on the employee page and with `readonly` for reviewers. `day` is any `TimesheetWeekDay` (or the pieces
 * of it in `DayInfo`); `entries` are the drafts of this day only (`draftFromEntry` turns saved entries into drafts).
 */
const props = withDefaults(
  defineProps<{
    day: DayInfo
    /** The entries of this day. */
    entries: EntryDraft[]
    /** The person's own projects, suggested first (editable only). */
    projects?: Array<{ id: string; name: string }>
    /** Project names used before, suggested after the listed projects (editable only). */
    projectNames?: string[]
    /** Earlier activities, suggested while typing an activity (editable only). */
    activityNames?: string[]
    /** Problems to show under each row, by `EntryDraft.key`. */
    issues?: Record<string, string[]>
    /** Problems of the whole day, e.g. more than 24 hours. */
    dayIssues?: string[]
    /** No inputs or actions: rows are plain text. */
    readonly?: boolean
    /** Today's date (`YYYY-MM-DD`); that day gets the highlighted tile and the "Today" label. */
    today?: string
    /** False once the sheet is full (80 entries): the add button is disabled. */
    canAdd?: boolean
  }>(),
  { projects: () => [], projectNames: () => [], activityNames: () => [], issues: () => ({}), dayIssues: () => [], canAdd: true },
)

const emit = defineEmits<{
  add: []
  patch: [key: string, changes: Partial<EntryDraft>]
  remove: [key: string]
  copy: [key: string]
}>()

const tile = computed(() => dayTile(props.day.date))
const isToday = computed(() => props.day.date === props.today)
const dayLabel = computed(() => `${tile.value.weekday} ${tile.value.day}`)
const off = computed(() => props.day.kind !== 'working')
const locked = computed(() => isDayLocked(props.day))

const total = computed(() => props.entries.reduce((sum, entry) => sum + (draftMinutes(entry) ?? 0), 0))
const state = computed(() => dayState(total.value, props.day))
const overlapping = computed(() => overlappingDraftKeys(props.entries))
const timeline = computed(() => dayTimeline(props.entries, props.day))
const hasPunch = computed(() => Boolean(props.day.checkInAt))
const isHoliday = computed(() => props.day.kind === 'holiday')
const holidayVisual = computed(() => (props.day.holiday || isHoliday.value ? holidayVisualFor(props.day.holiday || 'Holiday') : null))

const KIND_PILL: Record<string, { text: string; tone: string }> = {
  weekly_off: { text: 'Weekly off', tone: 'bg-muted text-muted-foreground ring-border' },
  holiday: { text: 'Holiday', tone: 'bg-info/10 text-info ring-info/25' },
  not_employed: { text: 'Before you joined', tone: 'bg-muted text-muted-foreground ring-border' },
}

/** A quiet note for a day with nothing on it. */
const emptyLabel = computed(() => {
  if (props.entries.length) return null
  if (props.day.future) return 'Upcoming'
  if (props.day.kind === 'not_employed') return 'Before you joined'
  if (props.day.kind === 'holiday') return props.day.holiday || 'Holiday'
  if (props.day.kind === 'weekly_off') return 'Weekly off'
  return props.readonly ? 'Nothing logged' : null
})
const showAdd = computed(() => !props.readonly && !locked.value)

const TONE_TEXT: Record<StateTone, string> = {
  success: 'text-success',
  warning: 'text-amber-700 dark:text-warning',
  danger: 'text-destructive',
  neutral: 'text-foreground',
}
const TONE_BAR: Record<StateTone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  neutral: 'bg-primary',
}

const rowIssues = (key: string) => (props.issues[key] ?? []).filter((message) => message !== OVERLAP_ISSUE)
const totalText = computed(() => (total.value ? formatDurationInput(total.value) : '—'))
</script>

<template>
  <!--
    The section is a container: below 72rem wide (a phone, a tablet, a laptop with the sidebar open, the review panel)
    the date, its total and the day's figures sit in one header line with the activities under it at full width; only
    on a large desktop do the date, the activities and the total sit in three columns.
  -->
  <section
    :aria-label="`${tile.long} ${tile.day} ${tile.month}`"
    :class="[
      '@container border-b border-border/60 last:border-b-0',
      isHoliday
        ? 'bg-gradient-to-r from-info/[0.05] via-info/[0.02] to-transparent'
        : day.holiday
          ? 'bg-gradient-to-r from-amber-500/[0.04] via-transparent to-transparent'
          : off && !entries.length && 'bg-muted/30',
    ]"
  >
    <div class="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-3 px-3 py-3.5 sm:px-4 sm:py-4 @6xl:grid-cols-[10.5rem_minmax(0,1fr)_7rem]">
      <!-- Date -->
      <div class="flex min-w-0 items-start gap-3">
        <span
          :class="[
            'flex w-12 shrink-0 flex-col items-center rounded-xl py-1.5 leading-none ring-1 ring-inset',
            isToday
              ? 'bg-primary text-primary-foreground ring-primary'
              : isHoliday
                ? 'bg-info/10 text-info ring-info/25'
                : day.holiday
                  ? 'bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-300'
                  : off
                    ? 'bg-muted text-muted-foreground ring-border/60'
                    : 'bg-card text-foreground ring-border',
          ]"
          aria-hidden="true"
        >
          <span :class="['text-[10px] font-semibold tracking-wide uppercase', isToday ? 'text-primary-foreground/85' : isHoliday ? 'text-info/80' : 'text-muted-foreground']">
            {{ tile.weekday }}
          </span>
          <span class="mt-1 text-lg font-semibold tabular-nums">{{ tile.day }}</span>
        </span>
        <div class="min-w-0 flex-1 pt-0.5">
          <p class="flex flex-wrap items-center gap-1.5">
            <span :class="['text-sm font-semibold', off ? 'text-muted-foreground' : 'text-foreground']">
              {{ isToday ? 'Today' : tile.long }}
            </span>
            <span
              v-if="KIND_PILL[day.kind]"
              :class="['rounded-full px-1.5 py-px text-[10px] font-semibold ring-1 ring-inset', KIND_PILL[day.kind]!.tone]"
            >
              {{ KIND_PILL[day.kind]!.text }}
            </span>
            <span
              v-else-if="day.holiday"
              class="rounded-full bg-amber-500/10 px-1.5 py-px text-[10px] font-semibold text-amber-700 ring-1 ring-amber-500/25 ring-inset dark:text-amber-300"
            >
              Optional holiday
            </span>
          </p>
          <p v-if="day.holiday && (day.kind !== 'holiday' || entries.length || day.future)" class="mt-0.5 line-clamp-2 text-xs text-muted-foreground" :title="day.holiday">
            {{ day.holiday }}
          </p>
          <p
            v-if="hasPunch"
            class="mt-1 inline-flex items-center gap-1 rounded-md bg-muted/70 px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums"
            title="Punched in attendance"
          >
            <Fingerprint class="size-[11px]" aria-hidden="true" />
            {{ localTime(day.checkInAt!) }} – {{ day.checkOutAt ? localTime(day.checkOutAt) : '…' }}
          </p>
        </div>
        <!-- Total, at the end of the date line until the three-column layout has a column for it -->
        <div class="shrink-0 text-end @6xl:hidden">
          <p :class="['text-sm font-semibold tabular-nums sm:text-base', total ? TONE_TEXT[state.tone] : 'text-muted-foreground']">{{ totalText }}</p>
          <p v-if="day.expectedMinutes" class="text-[11px] text-muted-foreground tabular-nums">of {{ formatHoursMinutes(day.expectedMinutes) }}</p>
          <div v-if="day.expectedMinutes || total" class="mt-1.5 ms-auto h-1 w-14 overflow-hidden rounded-full bg-muted sm:w-16" aria-hidden="true">
            <div :class="['h-full rounded-full transition-[width] duration-500', TONE_BAR[state.tone]]" :style="{ width: `${state.fill}%` }" />
          </div>
        </div>
      </div>

      <!-- Activities -->
      <div class="@container min-w-0 space-y-2">
        <TimesheetEntryRow
          v-for="entry in entries"
          :key="entry.key"
          :draft="entry"
          :projects="projects"
          :project-names="projectNames"
          :activity-names="activityNames"
          :issues="rowIssues(entry.key)"
          :readonly="readonly"
          :locked="locked"
          :overlapping="overlapping.has(entry.key)"
          :day-label="dayLabel"
          :id-prefix="`entry-${entry.key}`"
          @patch="(changes) => emit('patch', entry.key, changes)"
          @remove="emit('remove', entry.key)"
          @copy="emit('copy', entry.key)"
        />

        <p v-if="overlapping.size" class="text-xs font-medium text-destructive" aria-live="polite">Some of these times overlap.</p>
        <p v-for="issue in dayIssues" :key="issue" class="text-xs font-medium text-destructive" aria-live="polite">{{ issue }}</p>

        <!-- The day as a strip from 06:00 to 22:00 -->
        <div
          v-if="timeline.segments.length"
          class="relative mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
          role="img"
          :aria-label="`Day from 06:00 to 22:00: ${timeline.segments.map((segment) => segment.label).join(', ')}`"
        >
          <span
            v-if="timeline.punch"
            class="absolute inset-y-0 rounded-full bg-foreground/10"
            :style="{ left: `${timeline.punch.left}%`, width: `${timeline.punch.width}%` }"
          />
          <span
            v-for="segment in timeline.segments"
            :key="segment.key"
            class="absolute inset-y-0 rounded-full"
            :style="{ left: `${segment.left}%`, width: `${segment.width}%`, background: segment.color }"
            :title="segment.label"
          />
        </div>

        <div
          v-if="holidayVisual && !entries.length"
          :class="[
            'flex items-center gap-3 rounded-xl px-3.5 py-2.5 ring-1 ring-inset',
            isHoliday
              ? 'bg-info/[0.06] ring-info/20'
              : 'bg-amber-500/[0.06] ring-amber-500/20',
          ]"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-lg"
            :class="holidayVisual.tone"
            aria-hidden="true"
          >
            <component :is="holidayVisual.icon" class="size-4" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-foreground">{{ day.holiday || 'Holiday' }}</p>
            <p class="text-xs text-muted-foreground">
              {{ isHoliday ? 'Company holiday — no hours required' : 'Optional holiday — normal working day' }}
            </p>
          </div>
        </div>

        <div v-if="(emptyLabel && !holidayVisual) || showAdd" class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p v-if="emptyLabel && !holidayVisual" class="flex min-h-8 min-w-0 items-center text-xs text-muted-foreground">{{ emptyLabel }}</p>
          <button
            v-if="showAdd"
            type="button"
            class="inline-flex h-10 items-center gap-1.5 rounded-lg border border-dashed border-border px-3.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-fine:h-8 pointer-fine:px-3"
            :disabled="!canAdd"
            @click="emit('add')"
          >
            <Plus class="size-3.5" aria-hidden="true" />Add activity
          </button>
        </div>
      </div>

      <!-- Day total -->
      <div class="hidden pt-1 text-end @6xl:block">
        <p :class="['text-base font-semibold tabular-nums', total ? TONE_TEXT[state.tone] : 'text-muted-foreground']">{{ totalText }}</p>
        <p v-if="day.expectedMinutes" class="text-[11px] text-muted-foreground tabular-nums">of {{ formatHoursMinutes(day.expectedMinutes) }}</p>
        <div v-if="day.expectedMinutes || total" class="mt-1.5 ms-auto h-1 w-16 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div :class="['h-full rounded-full transition-[width] duration-500', TONE_BAR[state.tone]]" :style="{ width: `${state.fill}%` }" />
        </div>
      </div>
    </div>
  </section>
</template>
