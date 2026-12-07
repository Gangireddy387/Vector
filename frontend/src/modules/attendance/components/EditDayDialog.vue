<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FormField from '@/components/common/FormField.vue'
import { SelectField } from '@/components/forms'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import type { UserSummary } from '@/types/models'
import { type AttendanceRecord, type EditableStatus, type SaveRecordInput, type WorkMode, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER, STATUS_META, dayLabel, formatMinutes, timeInZone, timeRange, zoneDiffers } from '../utils'

/**
 * HR sets or corrects one day for a person (every change is audited, so a reason is required) or removes the record.
 * `timeZone` is the person's own zone: the server reads the typed times in it, and the record's times are shown in it.
 */
const props = defineProps<{ open: boolean; user: UserSummary | null; date: string; record: AttendanceRecord | null; timeZone?: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; saved: [] }>()

const confirm = useConfirm()

const AUTO = ''
const status = ref<string>(AUTO)
const checkIn = ref('')
const checkOut = ref('')
const workMode = ref<string>('office')
const note = ref('')
const saving = ref(false)
const removing = ref(false)

const statusOptions = [
  { value: AUTO, label: 'Work it out from the times', description: 'Present, half day or absent by hours worked' },
  ...(['present', 'half_day', 'absent', 'leave', 'unpaid_leave'] as const).map((value) => ({ value, label: STATUS_META[value].label })),
]
const modeOptions = [
  { value: 'office', label: 'Office' },
  { value: 'remote', label: 'Remote' },
]

watch(
  () => [props.open, props.date, props.user?.id] as const,
  ([open]) => {
    if (!open) return
    status.value = AUTO
    const { checkInAt, checkOutAt } = props.record ?? {}
    // Existing times are shown in the person's zone, which is also how the server reads what is typed here.
    checkIn.value = checkInAt ? timeInZone(checkInAt, props.timeZone) : ''
    checkOut.value = checkOutAt ? timeInZone(checkOutAt, props.timeZone) : ''
    workMode.value = props.record?.workMode ?? 'office'
    note.value = ''
  },
  { immediate: true },
)

/** A day with no hours worked has no times, so picking one of these clears them and the status stands alone. */
const NO_TIMES: string[] = ['absent', 'leave', 'unpaid_leave']
watch(status, (value) => {
  if (NO_TIMES.includes(value)) {
    checkIn.value = ''
    checkOut.value = ''
  }
})

const zoneLabel = computed(() => props.timeZone ?? 'their time zone')
const otherZone = computed(() => zoneDiffers(props.timeZone))

const hasOneTime = computed(() => Boolean(checkIn.value) !== Boolean(checkOut.value))
const hasTimes = computed(() => Boolean(checkIn.value && checkOut.value))
const noteValid = computed(() => note.value.trim().length >= 3)

const problem = computed(() => {
  if (hasOneTime.value) return 'Enter both check-in and check-out, or leave both empty.'
  if (!hasTimes.value && status.value === AUTO) return 'Pick a status, or enter check-in and check-out times.'
  return null
})
const canSave = computed(() => !problem.value && noteValid.value)

const current = computed(() => {
  const record = props.record
  if (!record) return 'Nothing is recorded for this day yet.'
  const parts: string[] = []
  if (record.status) parts.push(STATUS_META[record.status].label)
  if (record.checkInAt) parts.push(`${timeRange(record.checkInAt, record.checkOutAt, props.timeZone)} (${zoneLabel.value})`)
  if (record.workedMinutes) parts.push(`${formatMinutes(record.workedMinutes)} worked`)
  return parts.join(' · ') || 'A record exists without times.'
})

async function save() {
  if (!props.user || !canSave.value) return
  const body: SaveRecordInput = {
    userId: props.user.id,
    workDate: props.date,
    note: note.value.trim(),
    workMode: workMode.value as WorkMode,
  }
  if (hasTimes.value) {
    body.checkIn = checkIn.value
    body.checkOut = checkOut.value
  }
  if (status.value !== AUTO) body.status = status.value as EditableStatus
  saving.value = true
  try {
    await attendanceApi.saveRecord(body)
    toast.success('Day updated')
    emit('update:open', false)
    emit('saved')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    saving.value = false
  }
}

async function removeRecord() {
  if (!props.record || !props.user) return
  const confirmed = await confirm({
    title: 'Remove this record?',
    description: `${props.user.name}'s attendance for ${dayLabel(props.date)} will be cleared. The day then counts as absent if it has passed.`,
    confirmLabel: 'Remove record',
    destructive: true,
  })
  if (!confirmed) return
  removing.value = true
  try {
    await attendanceApi.removeRecord(props.record.id)
    toast.success('Record removed')
    emit('update:open', false)
    emit('saved')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    removing.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => emit('update:open', value)">
    <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]" on-top>
      <DialogHeader>
        <DialogTitle>Edit day</DialogTitle>
        <DialogDescription>{{ user?.name }} · {{ dayLabel(date) }}</DialogDescription>
      </DialogHeader>
      <form class="space-y-3" @submit.prevent="save">
        <p class="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Now: {{ current }}</p>

        <FormField label="Status" for="edit-status">
          <SelectField id="edit-status" v-model="status" class="pointer-coarse:h-10" :options="statusOptions" aria-label="Status" />
        </FormField>
        <div class="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
          <FormField :label="`Check-in (${zoneLabel})`" for="edit-in" optional>
            <Input id="edit-in" v-model="checkIn" type="time" class="pointer-coarse:h-10" :aria-label="`Check-in time in ${zoneLabel}`" />
          </FormField>
          <FormField :label="`Check-out (${zoneLabel})`" for="edit-out" optional>
            <Input id="edit-out" v-model="checkOut" type="time" class="pointer-coarse:h-10" :aria-label="`Check-out time in ${zoneLabel}`" />
          </FormField>
        </div>
        <div class="-mt-1 flex flex-wrap items-start justify-between gap-x-2 gap-y-0.5">
          <p class="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
            Times are in {{ zoneLabel }}<template v-if="otherZone"> (their time zone, not yours)</template>. Leave both empty to set only the status.
          </p>
          <Button v-if="checkIn || checkOut" type="button" variant="link" size="xs" class="shrink-0 pointer-coarse:h-10" @click="() => { checkIn = ''; checkOut = '' }">Clear times</Button>
        </div>
        <FormField label="Worked from" for="edit-mode">
          <SelectField id="edit-mode" v-model="workMode" class="pointer-coarse:h-10" :options="modeOptions" aria-label="Worked from" />
        </FormField>
        <FormField label="Reason for the change" for="edit-note" :error="note && !noteValid ? 'Add a short reason (at least 3 characters)' : null" hint="Saved in the audit log.">
          <Textarea id="edit-note" v-model="note" rows="2" maxlength="500" placeholder="For example: Confirmed with the team lead." />
        </FormField>
        <p v-if="problem" class="text-xs text-destructive" role="alert">{{ problem }}</p>

        <DialogFooter :class="['sm:justify-between', SHEET_FOOTER]">
          <Button v-if="record" type="button" variant="ghost" class="text-destructive hover:text-destructive pointer-coarse:h-10" :loading="removing" @click="removeRecord">
            <Trash2 /> Remove record
          </Button>
          <span v-else />
          <div class="flex gap-2 max-sm:[&>button]:flex-1">
            <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="emit('update:open', false)">Cancel</Button>
            <Button type="submit" class="pointer-coarse:h-10" :loading="saving" :disabled="!canSave">Save</Button>
          </div>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
