<script setup lang="ts">
import { format, parseISO } from 'date-fns'
import { CalendarHeart, ChevronLeft, ChevronRight, Globe, Pencil, Plus, Trash2, Upload } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import FormField from '@/components/common/FormField.vue'
import { DateField } from '@/components/forms'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import { type Holiday, attendanceApi } from '../attendance.api'
import { holidayVisualFor } from '../holiday-icons'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, isConflict } from '../utils'
import HolidayImportDialog from './HolidayImportDialog.vue'

const confirm = useConfirm()

const year = ref(new Date().getFullYear())
const holidays = ref<Holiday[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
let request = 0

const formOpen = ref(false)
const importOpen = ref(false)
const importMode = ref<'online' | 'file'>('online')
const editing = ref<Holiday | null>(null)
const form = ref({ date: '', name: '', isOptional: false })
const saving = ref(false)
const removingId = ref<string | null>(null)

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await attendanceApi.listHolidays(year.value)
    if (current !== request) return
    holidays.value = result
    error.value = null
  } catch (failure) {
    if (current !== request) return
    error.value = getErrorMessage(failure)
    toast.error(error.value)
  } finally {
    if (current === request) loading.value = false
  }
}

onMounted(load)
watch(year, () => void load())

const weekday = (date: string) => format(parseISO(date), 'EEEE')
const longDate = (date: string) => format(parseISO(date), 'd MMM yyyy')

function openAdd() {
  editing.value = null
  form.value = { date: '', name: '', isOptional: false }
  formOpen.value = true
}

function openImport(mode: 'online' | 'file') {
  importMode.value = mode
  importOpen.value = true
}

function openEdit(holiday: Holiday) {
  editing.value = holiday
  form.value = { date: holiday.date, name: holiday.name, isOptional: holiday.isOptional }
  formOpen.value = true
}

const canSave = computed(() => Boolean(form.value.date) && form.value.name.trim().length > 0)

async function save() {
  if (!canSave.value) return
  saving.value = true
  const input = { date: form.value.date, name: form.value.name.trim(), isOptional: form.value.isOptional }
  try {
    if (editing.value) await attendanceApi.updateHoliday(editing.value.id, input)
    else await attendanceApi.createHoliday(input)
    toast.success(editing.value ? 'Holiday updated' : 'Holiday added')
    formOpen.value = false
    const savedYear = Number(input.date.slice(0, 4))
    if (savedYear !== year.value) year.value = savedYear
    else await load()
  } catch (failure) {
    toast.error(isConflict(failure) ? 'There is already a holiday on that date. Edit that one instead, or pick another date.' : getErrorMessage(failure))
  } finally {
    saving.value = false
  }
}

async function remove(holiday: Holiday) {
  const confirmed = await confirm({
    title: `Delete ${holiday.name}?`,
    description: `${longDate(holiday.date)} becomes a normal working day (unless it is a weekly off).`,
    confirmLabel: 'Delete holiday',
    destructive: true,
  })
  if (!confirmed) return
  removingId.value = holiday.id
  try {
    await attendanceApi.removeHoliday(holiday.id)
    toast.success('Holiday deleted')
    await load()
  } catch (failure) {
    toast.error(getErrorMessage(failure))
  } finally {
    removingId.value = null
  }
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div class="flex items-center justify-between gap-1.5 sm:justify-start">
        <div class="flex items-center gap-1.5">
          <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Previous year" :disabled="loading" @click="year -= 1"><ChevronLeft /></Button>
          <span class="min-w-16 text-center text-sm font-semibold tabular-nums" aria-live="polite">{{ year }}</span>
          <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Next year" :disabled="loading" @click="year += 1"><ChevronRight /></Button>
        </div>
        <Button size="sm" class="pointer-coarse:h-10 sm:hidden" @click="openAdd"><Plus /> Add</Button>
      </div>
      <div class="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" @click="openImport('online')"><Globe /> From country</Button>
        <Button variant="outline" size="sm" class="pointer-coarse:h-10" @click="openImport('file')"><Upload /> Upload file</Button>
        <Button size="sm" class="hidden pointer-coarse:h-10 sm:inline-flex" @click="openAdd"><Plus /> Add holiday</Button>
      </div>
    </div>
    <p class="text-xs text-muted-foreground">Company holidays are not working days. Optional holidays are still working days.</p>

    <div v-if="loading && !holidays.length" class="space-y-2"><Skeleton v-for="index in 4" :key="index" class="h-14 rounded-xl" /></div>
    <EmptyState v-else-if="error && !holidays.length" :icon="CalendarHeart" title="Holidays did not load" :description="error">
      <Button @click="load">Try again</Button>
    </EmptyState>
    <EmptyState v-else-if="!holidays.length" :icon="CalendarHeart" :title="`No holidays in ${year}`" description="Add the days your company is closed so nobody is marked absent.">
      <div class="flex flex-wrap justify-center gap-2">
        <Button variant="outline" @click="openImport('online')"><Globe /> Import by country</Button>
        <Button variant="outline" @click="openImport('file')"><Upload /> Upload file</Button>
        <Button @click="openAdd"><Plus /> Add holiday</Button>
      </div>
    </EmptyState>
    <ul v-else class="space-y-2" :class="loading && 'opacity-60'">
      <li
        v-for="holiday in holidays"
        :key="holiday.id"
        class="flex flex-col gap-2.5 rounded-xl border bg-card p-3 shadow-soft sm:flex-row sm:items-center sm:gap-3"
      >
        <div class="flex min-w-0 flex-1 items-center gap-3">
          <div class="w-11 shrink-0 text-center sm:w-14">
            <p class="text-base leading-none font-semibold tabular-nums sm:text-lg">{{ holiday.date.slice(8, 10) }}</p>
            <p class="mt-0.5 text-[11px] text-muted-foreground uppercase">{{ format(parseISO(holiday.date), 'MMM') }}</p>
          </div>
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-lg"
            :class="holidayVisualFor(holiday.name).tone"
            aria-hidden="true"
          >
            <component :is="holidayVisualFor(holiday.name).icon" class="size-4" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-snug font-medium">
              <span class="min-w-0 break-words">{{ holiday.name }}</span>
              <Badge v-if="holiday.isOptional" variant="secondary" class="rounded-full">Optional</Badge>
            </p>
            <p class="mt-0.5 text-xs text-muted-foreground">{{ weekday(holiday.date) }}</p>
          </div>
        </div>
        <div class="flex shrink-0 items-center justify-end gap-1.5 border-t border-border/50 pt-2 sm:border-t-0 sm:pt-0">
          <Button variant="outline" size="sm" class="h-8 gap-1.5 px-2.5 text-xs pointer-coarse:h-9 sm:size-8 sm:px-0" :aria-label="`Edit ${holiday.name}`" @click="openEdit(holiday)">
            <Pencil class="size-3.5" /><span class="sm:hidden">Edit</span>
          </Button>
          <Button variant="outline" size="sm" class="h-8 gap-1.5 px-2.5 text-xs text-destructive pointer-coarse:h-9 sm:size-8 sm:px-0" :aria-label="`Delete ${holiday.name}`" :loading="removingId === holiday.id" @click="remove(holiday)">
            <Trash2 class="size-3.5" /><span class="sm:hidden">Delete</span>
          </Button>
        </div>
      </li>
    </ul>

    <Dialog :open="formOpen" @update:open="(value: boolean) => (formOpen = value)">
      <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]">
        <DialogHeader>
          <DialogTitle>{{ editing ? 'Edit holiday' : 'Add holiday' }}</DialogTitle>
          <DialogDescription>Everyone gets this day off, and nobody is marked absent on it.</DialogDescription>
        </DialogHeader>
        <form class="space-y-3" @submit.prevent="save">
          <FormField label="Date" for="holiday-date">
            <DateField id="holiday-date" v-model="form.date" class="pointer-coarse:h-10" :clearable="false" aria-label="Holiday date" />
          </FormField>
          <FormField label="Name" for="holiday-name">
            <Input id="holiday-name" v-model="form.name" class="pointer-coarse:h-10" maxlength="120" placeholder="For example: Independence Day" autocomplete="off" />
          </FormField>
          <div class="space-y-1.5">
            <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -- the label wraps a custom switch/checkbox -->
            <label class="flex min-h-10 w-fit max-w-full cursor-pointer items-center gap-3 text-sm"><Switch id="holiday-optional" v-model="form.isOptional" /> Optional holiday</label>
            <p class="text-xs text-muted-foreground">Optional holidays are still working days. They are only shown in the calendar.</p>
          </div>
          <DialogFooter :class="SHEET_FOOTER_ROW">
            <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="formOpen = false">Cancel</Button>
            <Button type="submit" class="pointer-coarse:h-10" :loading="saving" :disabled="!canSave">{{ editing ? 'Save' : 'Add holiday' }}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <HolidayImportDialog
      v-model:open="importOpen"
      :mode="importMode"
      :year="year"
      :existing-dates="holidays.map((h) => h.date)"
      @imported="load"
    />
  </div>
</template>
