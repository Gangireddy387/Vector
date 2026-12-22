<script setup lang="ts">
import { Settings2 } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import FormField from '@/components/common/FormField.vue'
import { DateField, NumberField, SelectField, TimeField } from '@/components/forms'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { getErrorMessage } from '@/lib/http'
import { type HrSettings, attendanceApi } from '../attendance.api'
import { WEEKDAY_NAMES, WEEKDAY_SHORT, changedSettings, formatMinutes, validateSettings } from '../utils'

const original = ref<HrSettings | null>(null)
const form = ref<HrSettings | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const saving = ref(false)

const clone = (settings: HrSettings): HrSettings => ({
  ...settings,
  weeklyOffs: [...settings.weeklyOffs],
  annualPaidLeaveDays: settings.annualPaidLeaveDays ?? 18,
})

async function load() {
  loading.value = true
  try {
    const settings = await attendanceApi.getSettings()
    original.value = settings
    form.value = clone(settings)
    loadError.value = null
  } catch (error) {
    loadError.value = getErrorMessage(error)
    toast.error(loadError.value)
  } finally {
    loading.value = false
  }
}
onMounted(load)

const patch = computed(() => (original.value && form.value ? changedSettings(original.value, form.value) : {}))
const dirty = computed(() => Object.keys(patch.value).length > 0)
const problem = computed(() => (form.value ? validateSettings(form.value) : null))

/** NumberField keeps text; these bridge it to the numeric settings. */
function numberModel(key: 'graceMinutes' | 'fullDayMinutes' | 'halfDayMinutes' | 'overtimeAfterMinutes' | 'regularizationWindowDays' | 'annualPaidLeaveDays') {
  return computed({
    get: () => (form.value ? String(form.value[key]) : ''),
    set: (value: string) => {
      if (form.value && value !== '') form.value[key] = Number(value)
    },
  })
}
const grace = numberModel('graceMinutes')
const fullDay = numberModel('fullDayMinutes')
const halfDay = numberModel('halfDayMinutes')
const overtimeAfter = numberModel('overtimeAfterMinutes')
const windowDays = numberModel('regularizationWindowDays')
const paidLeaveDays = numberModel('annualPaidLeaveDays')

const dueWeekday = computed({
  get: () => String(form.value?.timesheetDueWeekday ?? 1),
  set: (value: string) => {
    if (form.value) form.value.timesheetDueWeekday = Number(value)
  },
})
const missedAction = computed({
  get: () => form.value?.timesheetMissedAction ?? 'flag',
  set: (value: string | null | undefined) => {
    if (form.value && (value === 'flag' || value === 'lop')) form.value.timesheetMissedAction = value
  },
})
const timesheetsFrom = computed({
  get: () => form.value?.timesheetsFrom ?? '',
  set: (value: string) => {
    if (form.value) form.value.timesheetsFrom = value || null
  },
})

const weekdayOptions = WEEKDAY_NAMES.map((name, index) => ({ value: String(index), label: name }))
const actionOptions = [
  { value: 'flag', label: 'Only flag it', description: 'Shows a warning in the payroll hours; no pay is lost.' },
  { value: 'lop', label: 'Count as loss of pay', description: 'Worked days in a week with no timesheet count as loss of pay.' },
]

function toggleOff(day: number, checked: boolean) {
  if (!form.value) return
  const set = new Set(form.value.weeklyOffs)
  if (checked) set.add(day)
  else set.delete(day)
  form.value.weeklyOffs = [...set].sort()
}

async function save() {
  if (!original.value || !dirty.value || problem.value) return
  saving.value = true
  try {
    const saved = await attendanceApi.updateSettings(patch.value)
    original.value = saved
    form.value = clone(saved)
    toast.success('Working rules saved')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    saving.value = false
  }
}

const reset = () => original.value && (form.value = clone(original.value))
</script>

<template>
  <div>
    <div v-if="loading" class="space-y-3"><Skeleton v-for="index in 3" :key="index" class="h-40 rounded-2xl" /></div>
    <EmptyState v-else-if="loadError || !form" :icon="Settings2" title="Working rules did not load" :description="loadError ?? undefined">
      <Button @click="load">Try again</Button>
    </EmptyState>

    <form v-else class="space-y-4" @submit.prevent="save">
      <Card class="gap-4 p-4 sm:p-5">
        <div>
          <h2 class="text-base font-semibold">Working day</h2>
          <p class="text-[13px] text-muted-foreground">Used to decide whether a day is present, a half day or late.</p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="Shift starts" for="rule-shift">
            <TimeField id="rule-shift" v-model="form.shiftStart" class="pointer-coarse:h-10" aria-label="Shift start time" />
          </FormField>
          <FormField label="Grace period (minutes)" for="rule-grace" hint="Arriving within this time of the shift start is not late.">
            <NumberField id="rule-grace" v-model="grace" class="pointer-coarse:h-11" :min="0" :max="240" :step="5" aria-label="Grace period in minutes" />
          </FormField>
          <FormField label="Correction window (days)" for="rule-window" hint="How far back people can ask for a correction.">
            <NumberField id="rule-window" v-model="windowDays" class="pointer-coarse:h-11" :min="1" :max="180" aria-label="Correction window in days" />
          </FormField>
          <FormField label="Paid leave (days a year)" for="rule-leave" hint="Pending requests hold these days until they are approved or cancelled.">
            <NumberField id="rule-leave" v-model="paidLeaveDays" class="pointer-coarse:h-11" :min="0" :max="365" aria-label="Paid leave days a year" />
          </FormField>
          <FormField label="Full day (minutes)" for="rule-full" :hint="`= ${formatMinutes(form.fullDayMinutes)} worked counts as present`">
            <NumberField id="rule-full" v-model="fullDay" class="pointer-coarse:h-11" :min="60" :max="1440" :step="15" aria-label="Full day in minutes" />
          </FormField>
          <FormField label="Half day (minutes)" for="rule-half" :hint="`= ${formatMinutes(form.halfDayMinutes)} worked counts as a half day (at most a full day)`">
            <NumberField id="rule-half" v-model="halfDay" class="pointer-coarse:h-11" :min="30" :max="1440" :step="15" aria-label="Half day in minutes" />
          </FormField>
        </div>

        <fieldset class="space-y-2">
          <legend class="text-sm font-medium">Weekly offs</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-0 pointer-coarse:gap-x-3 sm:gap-y-2">
            <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -- the label wraps a custom switch/checkbox -->
            <label v-for="(name, day) in WEEKDAY_SHORT" :key="name" class="flex min-h-10 cursor-pointer items-center gap-2 pr-1 text-sm" :title="WEEKDAY_NAMES[day]"><Checkbox :id="`off-${day}`" class="rounded-[4px]" :model-value="form.weeklyOffs.includes(day)" :aria-label="`${WEEKDAY_NAMES[day]} is a weekly off`" @update:model-value="(value) => toggleOff(day, value === true)" /> {{ name }}</label>
          </div>
          <p class="text-xs text-muted-foreground">These days are not working days, so nobody is marked absent on them.</p>
        </fieldset>
      </Card>

      <Card class="gap-4 p-4 sm:p-5">
        <div>
          <h2 class="text-base font-semibold">Overtime</h2>
          <p class="text-[13px] text-muted-foreground">Track time worked beyond a normal day.</p>
        </div>
        <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -- the label wraps a custom switch/checkbox -->
        <label class="flex min-h-10 w-fit max-w-full cursor-pointer items-center gap-3 text-sm"><Switch id="rule-overtime" v-model="form.overtimeEnabled" /> Track overtime</label>
        <FormField v-if="form.overtimeEnabled" label="Overtime starts after (minutes)" for="rule-ot" :hint="`= after ${formatMinutes(form.overtimeAfterMinutes)} of work in a day`" class="max-w-sm">
          <NumberField id="rule-ot" v-model="overtimeAfter" class="pointer-coarse:h-11" :min="60" :max="1440" :step="15" aria-label="Overtime starts after this many minutes" />
        </FormField>
      </Card>

      <Card class="gap-4 p-4 sm:p-5">
        <div>
          <h2 class="text-base font-semibold">Timesheets</h2>
          <p class="text-[13px] text-muted-foreground">Ask people to log what they worked on each week.</p>
        </div>
        <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -- the label wraps a custom switch/checkbox -->
        <label class="flex min-h-10 w-fit max-w-full cursor-pointer items-center gap-3 text-sm"><Switch id="rule-ts" v-model="form.timesheetsRequired" /> Weekly timesheets are required</label>
        <div v-if="form.timesheetsRequired" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="Required from" for="rule-ts-from" optional hint="Weeks start on Monday, so this snaps to that week's Monday. Empty means from now on.">
            <DateField id="rule-ts-from" v-model="timesheetsFrom" class="pointer-coarse:h-10" placeholder="Pick a date" aria-label="Timesheets required from" />
          </FormField>
          <FormField label="Due every" for="rule-ts-due" hint="The week's timesheet is due on this day of the following week.">
            <SelectField id="rule-ts-due" v-model="dueWeekday" class="pointer-coarse:h-10" :options="weekdayOptions" aria-label="Timesheet due day" />
          </FormField>
          <FormField label="If a timesheet is missed" for="rule-ts-miss">
            <SelectField id="rule-ts-miss" v-model="missedAction" class="pointer-coarse:h-10" :options="actionOptions" aria-label="What happens when a timesheet is missed" />
          </FormField>
        </div>
      </Card>

      <div
        class="sticky bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] z-20 flex flex-col-reverse gap-2 rounded-xl border border-border bg-card/95 p-3 shadow-elevated backdrop-blur sm:flex-row sm:items-center sm:justify-end md:bottom-3"
      >
        <p v-if="problem" class="text-xs text-destructive sm:mr-auto" role="alert">{{ problem }}</p>
        <p v-else-if="dirty" class="text-xs text-muted-foreground sm:mr-auto">You have unsaved changes.</p>
        <Button type="button" variant="outline" class="pointer-coarse:h-10" :disabled="!dirty || saving" @click="reset">Discard changes</Button>
        <Button type="submit" class="pointer-coarse:h-10" :loading="saving" :disabled="!dirty || Boolean(problem)">Save rules</Button>
      </div>
    </form>
  </div>
</template>
