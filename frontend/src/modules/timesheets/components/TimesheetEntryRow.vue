<script setup lang="ts">
import { ArrowRight, Clock3, Copy, MessageSquarePlus, MessageSquareText, Tag, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import {
  type EntryDraft,
  MAX_ACTIVITY_LENGTH,
  MAX_ENTRY_NOTE_LENGTH,
  MAX_PROJECT_LENGTH,
  draftMinutes,
  formatHoursMinutes,
} from '../timesheet-format'
import { projectColor } from '../timesheet-grid'
import SuggestInput, { type SuggestOption } from './SuggestInput.vue'

/**
 * One activity of a day as a single rounded row: project (with a stable colour dot), activity, From → To and a duration
 * pill, with note / copy / remove actions that appear on hover (always visible on touch screens and when the row is
 * narrow). Read-only, it is plain text in the same layout.
 *
 * The row lays itself out by its own width (container queries): below `@xl` it is a small stack (project with the
 * actions, activity, then the times with the duration) so every control is a comfortable tap target from 320px up;
 * from `@xl` it is a wrapping row, and from `@3xl` a single line.
 */
const props = withDefaults(
  defineProps<{
    draft: EntryDraft
    /** Projects the person can pick from (their own projects); suggested first. */
    projects?: Array<{ id: string; name: string }>
    /** Project names used before (this and last week); suggested after the listed projects. */
    projectNames?: string[]
    /** Earlier activities; suggested while typing the activity. */
    activityNames?: string[]
    /** Problems to show under the row. */
    issues?: string[]
    readonly?: boolean
    /** The day cannot take time (it has not happened yet, or is before the person joined). */
    locked?: boolean
    /** This row's From–To overlaps another row of the day. */
    overlapping?: boolean
    /** Names the day in field labels, e.g. "Mon 1". */
    dayLabel: string
    /** Unique per row so ids stay unique. */
    idPrefix: string
  }>(),
  { projects: () => [], projectNames: () => [], activityNames: () => [], issues: () => [] },
)

const emit = defineEmits<{
  patch: [changes: Partial<EntryDraft>]
  remove: []
  copy: []
}>()

const LISTED = 'project:'
const USED = 'name:'

const projectOptions = computed<SuggestOption[]>(() => {
  const listed = props.projects.map((project) => ({ id: `${LISTED}${project.id}`, label: project.name, meta: 'Your project' }))
  const seen = new Set(listed.map((option) => option.label.toLowerCase()))
  const used: SuggestOption[] = []
  for (const name of props.projectNames) {
    const key = name.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    used.push({ id: `${USED}${name}`, label: name.trim(), meta: 'Used before' })
  }
  return [...listed, ...used]
})
const activityOptions = computed<SuggestOption[]>(() => {
  const seen = new Set<string>()
  return props.activityNames.flatMap((name) => {
    const key = name.trim().toLowerCase()
    if (!key || seen.has(key)) return []
    seen.add(key)
    return [{ id: name.trim(), label: name.trim() }]
  })
})

function chooseProject(option: SuggestOption) {
  if (option.id.startsWith(LISTED)) emit('patch', { projectId: option.id.slice(LISTED.length), project: option.label, custom: false })
  else emit('patch', { projectId: null, project: option.label, custom: true })
}

/** Typing is a custom project name, unless it is exactly one of the person's own projects. */
function typeProject(value: string) {
  const listed = props.projects.find((project) => project.name.trim().toLowerCase() === value.trim().toLowerCase())
  if (listed) emit('patch', { projectId: listed.id, project: listed.name, custom: false })
  else emit('patch', { project: value, projectId: null, custom: true })
}

const minutes = computed(() => draftMinutes(props.draft))
const hasStart = computed(() => Boolean(props.draft.start))
const hasEnd = computed(() => Boolean(props.draft.end))
const timed = computed(() => hasStart.value && hasEnd.value)
const hasTime = computed(() => hasStart.value || hasEnd.value || Boolean(props.draft.duration.trim()) || (minutes.value ?? 0) > 0)
const missingProject = computed(() => !props.draft.project.trim() && hasTime.value)
const invalid = computed(() => props.issues.length > 0 || Boolean(props.overlapping))
const nextDay = computed(() => timed.value && props.draft.end < props.draft.start)

function setStart(value: string) {
  emit('patch', value && props.draft.end ? { start: value, duration: '' } : { start: value })
}
function setEnd(value: string) {
  emit('patch', value && props.draft.start ? { end: value, duration: '' } : { end: value })
}
function setDuration(value: string) {
  emit('patch', { duration: value })
}

const noteOpen = ref(Boolean(props.draft.note))
const noteShown = computed(() => (props.readonly ? Boolean(props.draft.note) : noteOpen.value))

/** Clicking the time opens the browser's picker (the clock icon of the input is hidden); typing still works. */
function openPicker(event: MouseEvent) {
  try {
    ;(event.target as HTMLInputElement).showPicker?.()
  } catch {
    // Some browsers refuse outside a trusted gesture.
  }
}

/*
 * Sizes: 40px tall controls on phones and on any touch screen, 36px (32px icon buttons) for a mouse on a wide row.
 * Text is 16px below `md` so iOS does not zoom the page when a field gets focus (the shared Input does the same).
 * `scroll-mb-*` keeps a focused field clear of the sticky save bar and the mobile tab bar.
 */
const fieldText = 'text-base md:text-[13px]'
const smallText = 'text-base md:text-xs'
const scrollClear = 'scroll-mb-16 md:scroll-mb-24'
const bare = `min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed ${scrollClear}`
const timeInput = `h-full min-w-0 flex-1 bg-transparent text-center ${fieldText} font-medium tabular-nums outline-none disabled:cursor-not-allowed ${scrollClear} @xl:flex-none max-md:@xl:w-[5.4rem] md:@xl:w-[4.6rem] [&::-webkit-calendar-picker-indicator]:hidden`
const iconButton =
  'inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 @xl:pointer-fine:size-8'
const pillBase = 'inline-flex items-center justify-center rounded-full px-2.5 text-xs font-semibold tabular-nums'
/** Read-only figure pills: 32px on narrow rows, 28px on wide ones. */
const pill = `${pillBase} col-start-2 row-start-3 h-8 min-w-16 @max-[18.5rem]:col-start-1 @max-[18.5rem]:row-start-4 @max-[18.5rem]:justify-self-start @xl:h-7 @xl:min-w-[4.75rem]`
/** The hours box is a field: as tall as the other fields. */
const hoursPill = `${pillBase} col-start-2 row-start-3 h-10 min-w-[5.5rem] gap-1 bg-muted ring-1 ring-border/60 ring-inset focus-within:ring-2 focus-within:ring-primary/40 @max-[18.5rem]:col-start-1 @max-[18.5rem]:row-start-4 @max-[18.5rem]:justify-self-start @xl:min-w-[4.75rem] @xl:pointer-fine:h-7`
</script>

<template>
  <div
    :class="[
      'group/entry rounded-xl bg-card ring-1 transition',
      invalid
        ? 'ring-2 ring-destructive/50'
        : readonly
          ? 'ring-border/70'
          : 'ring-border/70 focus-within:ring-2 focus-within:ring-primary/40 hover:shadow-soft hover:ring-border',
    ]"
    :data-invalid="invalid ? 'true' : undefined"
  >
    <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 p-1 @xl:flex @xl:flex-wrap @3xl:flex-nowrap">
      <!-- Project -->
      <div v-if="readonly" class="col-span-2 row-start-1 flex min-h-9 min-w-0 items-center gap-2 px-2.5 py-1 @xl:col-auto @xl:flex-[1.3_1_12rem]">
        <span class="size-2.5 shrink-0 rounded-full ring-2 ring-card" :style="{ background: projectColor(draft.project) }" aria-hidden="true" />
        <span class="min-w-0 text-[13px] font-medium break-words @xl:truncate" :title="draft.project">{{ draft.project || 'No project' }}</span>
      </div>
      <SuggestInput
        v-else
        :model-value="draft.project"
        :options="projectOptions"
        :label="`${dayLabel}: project`"
        placeholder="Project"
        :maxlength="MAX_PROJECT_LENGTH"
        :disabled="locked"
        :invalid="missingProject"
        :input-class="`font-medium text-foreground ${scrollClear}`"
        :class="[
          'col-start-1 row-start-1 h-10 gap-2 rounded-lg px-2.5 hover:bg-muted/60 @max-[18.5rem]:col-[1/-1] @xl:col-auto @xl:flex-[1.3_1_12rem] @xl:pointer-fine:h-9',
          missingProject && 'bg-destructive/10 hover:bg-destructive/10',
        ]"
        @update:model-value="typeProject"
        @select="chooseProject"
      >
        <template #leading>
          <span class="size-2.5 shrink-0 rounded-full ring-2 ring-card" :style="{ background: projectColor(draft.project) }" aria-hidden="true" />
        </template>
        <template #option="{ option }">
          <span class="size-2 shrink-0 rounded-full" :style="{ background: projectColor(option.label) }" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        </template>
      </SuggestInput>

      <span class="hidden h-5 w-px bg-border @3xl:block" aria-hidden="true" />

      <!-- Activity -->
      <div v-if="readonly" class="col-span-2 row-start-2 flex min-h-9 min-w-0 items-start gap-2 px-2.5 py-1.5 @xl:col-auto @xl:flex-[1_1_9rem] @xl:items-center @xl:py-1">
        <Tag class="mt-0.5 size-3.5 shrink-0 text-muted-foreground @xl:mt-0" aria-hidden="true" />
        <span class="min-w-0 text-[13px] break-words text-muted-foreground @xl:truncate" :title="draft.activity">{{ draft.activity || '—' }}</span>
      </div>
      <SuggestInput
        v-else
        :model-value="draft.activity"
        :options="activityOptions"
        :label="`${dayLabel}: activity`"
        placeholder="Activity"
        :maxlength="MAX_ACTIVITY_LENGTH"
        :disabled="locked"
        :input-class="`text-foreground ${scrollClear}`"
        class="col-span-2 row-start-2 h-10 gap-2 rounded-lg px-2.5 hover:bg-muted/60 @xl:col-auto @xl:flex-[1_1_9rem] @xl:pointer-fine:h-9"
        @update:model-value="(value: string) => emit('patch', { activity: value })"
        @select="(option: SuggestOption) => emit('patch', { activity: option.label })"
      >
        <template #leading>
          <Tag class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </template>
        <template #option="{ option }">
          <Tag class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        </template>
      </SuggestInput>

      <!-- From → To and the duration: grid cells of the narrow stack, one group on a wide row -->
      <div class="contents @xl:col-auto @xl:ms-auto @xl:flex @xl:flex-none @xl:items-center @xl:gap-1">
        <div
          :class="[
            'col-start-1 row-start-3 flex h-10 min-w-0 items-center gap-1 rounded-lg px-2 ring-1 ring-inset @max-[18.5rem]:col-[1/-1] @xl:flex-none @xl:pointer-fine:h-9',
            hasStart !== hasEnd ? 'bg-warning/10 ring-warning/40' : 'bg-muted/70 ring-border/50',
          ]"
        >
          <Clock3 class="hidden size-3.5 shrink-0 text-muted-foreground @xl:block" aria-hidden="true" />
          <template v-if="readonly">
            <span class="min-w-0 flex-1 text-center text-[13px] font-medium tabular-nums @xl:w-[3.4rem] @xl:flex-none">{{ draft.start || '—' }}</span>
            <ArrowRight class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="min-w-0 flex-1 text-center text-[13px] font-medium tabular-nums @xl:w-[3.4rem] @xl:flex-none">{{ draft.end || '—' }}</span>
          </template>
          <template v-else>
            <input
              :value="draft.start"
              type="time"
              :class="timeInput"
              :disabled="locked"
              :aria-label="`${dayLabel}: from`"
              @click="openPicker"
              @input="setStart(($event.target as HTMLInputElement).value)"
            />
            <ArrowRight class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              :value="draft.end"
              type="time"
              :class="timeInput"
              :disabled="locked"
              :aria-label="`${dayLabel}: to`"
              @click="openPicker"
              @input="setEnd(($event.target as HTMLInputElement).value)"
            />
          </template>
        </div>

        <!-- Duration -->
        <span
          v-if="timed"
          :class="[pill, minutes ? 'bg-primary/10 text-primary' : 'bg-warning/15 text-amber-700 dark:text-warning']"
          :title="nextDay ? 'Ends the next day' : 'Duration'"
        >
          {{ minutes ? formatHoursMinutes(minutes) : 'Check times' }}<span v-if="nextDay" class="ms-0.5 text-[10px] font-medium opacity-80">+1d</span>
        </span>
        <span v-else-if="hasStart || hasEnd" :class="[pill, 'bg-warning/15 text-[11px] text-amber-700 dark:text-warning']">
          {{ hasStart ? 'Add end' : 'Add start' }}
        </span>
        <span v-else-if="readonly" :class="[pill, 'bg-primary/10 text-primary']">{{ formatHoursMinutes(minutes ?? 0) }}</span>
        <label
          v-else
          :for="`${idPrefix}-hours`"
          :class="hoursPill"
          title="No times? Enter the hours, e.g. 7.5 or 7:30"
        >
          <input
            :id="`${idPrefix}-hours`"
            :value="draft.duration"
            :class="[bare, smallText, 'h-full w-12 flex-none text-center font-semibold tabular-nums']"
            inputmode="decimal"
            autocomplete="off"
            placeholder="0:00"
            :disabled="locked"
            :aria-label="`${dayLabel}: hours worked`"
            @input="setDuration(($event.target as HTMLInputElement).value)"
          />
          <span class="text-[11px] font-normal text-muted-foreground">hrs</span>
        </label>
      </div>

      <!-- Actions: next to the project on narrow rows, at the end of the row on wide ones -->
      <span
        v-if="!readonly"
        class="col-start-2 row-start-1 flex items-center opacity-100 transition-opacity @max-[18.5rem]:row-start-4 @xl:order-last @3xl:opacity-0 @3xl:group-focus-within/entry:opacity-100 @3xl:group-hover/entry:opacity-100 pointer-coarse:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <button
          type="button"
          :class="[iconButton, (draft.note || noteOpen) && 'text-primary']"
          :aria-label="noteOpen ? 'Hide note' : draft.note ? 'Edit note' : 'Add a note'"
          :aria-expanded="noteOpen"
          :title="draft.note ? 'Edit note' : 'Add a note'"
          :disabled="locked"
          @click="noteOpen = !noteOpen"
        >
          <MessageSquareText v-if="draft.note" class="size-[15px]" />
          <MessageSquarePlus v-else class="size-[15px]" />
        </button>
        <button
          type="button"
          :class="iconButton"
          aria-label="Copy to the next working day"
          title="Copy to the next working day"
          :disabled="locked"
          @click="emit('copy')"
        >
          <Copy class="size-3.5" />
        </button>
        <button
          type="button"
          :class="[iconButton, 'hover:bg-destructive/10 hover:text-destructive']"
          aria-label="Remove activity"
          title="Remove"
          :disabled="locked"
          @click="emit('remove')"
        >
          <Trash2 class="size-3.5" />
        </button>
      </span>
    </div>

    <!-- Note -->
    <div v-if="noteShown" class="flex items-center gap-2 border-t border-border/50 px-3.5 py-1">
      <MessageSquareText class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p v-if="readonly" class="min-w-0 py-1 text-xs break-words text-muted-foreground">{{ draft.note }}</p>
      <input
        v-else
        :value="draft.note"
        :class="[bare, smallText, 'h-10 text-muted-foreground md:h-9']"
        placeholder="Note for your reviewer (optional)"
        :maxlength="MAX_ENTRY_NOTE_LENGTH"
        :disabled="locked"
        :aria-label="`${dayLabel}: note`"
        @input="emit('patch', { note: ($event.target as HTMLInputElement).value })"
      />
    </div>

    <ul v-if="issues.length" class="space-y-0.5 border-t border-destructive/20 px-3.5 py-1.5 text-xs text-destructive" aria-live="polite">
      <li v-for="issue in issues" :key="issue">{{ issue }}</li>
    </ul>
  </div>
</template>
