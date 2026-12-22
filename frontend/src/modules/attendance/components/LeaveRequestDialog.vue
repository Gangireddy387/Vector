<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FormField from '@/components/common/FormField.vue'
import { DateField, SelectField } from '@/components/forms'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/http'
import { type LeavePreview, type LeaveType, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, leaveRangeLabel } from '../utils'

const props = defineProps<{ open: boolean; defaultDate?: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; saved: [] }>()

const startDate = ref('')
const endDate = ref('')
const type = ref<LeaveType>('paid')
const reason = ref('')
const saving = ref(false)
const preview = ref<LeavePreview | null>(null)
const previewError = ref<string | null>(null)
let previewRequest = 0

const typeOptions = [
  { value: 'paid', label: 'Paid leave', description: 'Uses this year’s paid leave balance' },
  { value: 'unpaid', label: 'Unpaid leave', description: 'Counts as loss of pay' },
]

const reasonValid = computed(() => reason.value.trim().length >= 5)
const canSubmit = computed(
  () => Boolean(startDate.value && endDate.value && reasonValid.value && preview.value?.days && preview.value.enoughBalance),
)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    const day = props.defaultDate ?? ''
    startDate.value = day
    endDate.value = day
    type.value = 'paid'
    reason.value = ''
    preview.value = null
    previewError.value = null
  },
)

watch([startDate, endDate, type], async () => {
  if (!props.open || !startDate.value || !endDate.value) {
    preview.value = null
    return
  }
  const request = ++previewRequest
  try {
    const result = await attendanceApi.previewLeave({ startDate: startDate.value, endDate: endDate.value, type: type.value })
    if (request !== previewRequest) return
    preview.value = result
    previewError.value = null
  } catch (error) {
    if (request !== previewRequest) return
    preview.value = null
    previewError.value = getErrorMessage(error)
  }
})

async function submit() {
  if (!canSubmit.value) return
  saving.value = true
  try {
    await attendanceApi.requestLeave({
      startDate: startDate.value,
      endDate: endDate.value,
      type: type.value,
      reason: reason.value.trim(),
    })
    toast.success('Leave request sent')
    emit('update:open', false)
    emit('saved')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => emit('update:open', value)">
    <DialogContent :class="['sm:max-w-md', SHEET_DIALOG]">
      <DialogHeader>
        <DialogTitle>Ask for leave</DialogTitle>
        <DialogDescription>
          Weekends and company holidays are skipped. Your team lead, department head or HR decides, and approved days show on attendance for payroll.
        </DialogDescription>
      </DialogHeader>
      <form class="space-y-3" @submit.prevent="submit">
        <div class="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <FormField label="From" for="leave-from">
            <DateField id="leave-from" v-model="startDate" class="pointer-coarse:h-10" aria-label="Leave start date" />
          </FormField>
          <FormField label="To" for="leave-to">
            <DateField id="leave-to" v-model="endDate" class="pointer-coarse:h-10" aria-label="Leave end date" />
          </FormField>
        </div>
        <FormField label="Type" for="leave-type">
          <SelectField id="leave-type" v-model="type" :options="typeOptions" class="pointer-coarse:h-10" aria-label="Leave type" />
        </FormField>
        <p v-if="preview" class="rounded-lg bg-muted/60 px-3 py-2 text-[13px]">
          {{ preview.days }} working day{{ preview.days === 1 ? '' : 's' }}
          <template v-if="startDate && endDate"> · {{ leaveRangeLabel(startDate, endDate) }}</template>
          <template v-if="type === 'paid'">
            · {{ preview.balance.remaining }} paid day{{ preview.balance.remaining === 1 ? '' : 's' }} left in {{ preview.balance.year }}
          </template>
          <span v-if="!preview.days" class="mt-1 block text-destructive">Those dates are only weekends or holidays.</span>
          <span v-else-if="!preview.enoughBalance" class="mt-1 block text-destructive">That is more paid leave than you have left.</span>
        </p>
        <p v-else-if="previewError" class="text-xs text-destructive" role="alert">{{ previewError }}</p>
        <FormField label="Reason" for="leave-reason" :error="reason && !reasonValid ? 'Say why you need leave (at least 5 characters)' : null">
          <Textarea id="leave-reason" v-model="reason" rows="3" class="max-sm:min-h-24" maxlength="500" placeholder="For example: Family wedding on Friday." />
        </FormField>
        <DialogFooter :class="SHEET_FOOTER_ROW">
          <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="emit('update:open', false)">Cancel</Button>
          <Button type="submit" class="pointer-coarse:h-10" :loading="saving" :disabled="!canSubmit">Send request</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
