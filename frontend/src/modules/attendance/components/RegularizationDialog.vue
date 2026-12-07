<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FormField from '@/components/common/FormField.vue'
import { TimeField } from '@/components/forms'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/http'
import { type AttendanceRulesView, type CalendarDay, attendanceApi } from '../attendance.api'
import { SHEET_DIALOG, SHEET_FOOTER_ROW, addMinutesToTime, dayLabel, roundToQuarter, timeInZone } from '../utils'

/** "Request a correction" for one day: the person says when they really were in, and a lead / head / HR decides. */
const props = defineProps<{ open: boolean; day: CalendarDay | null; settings: AttendanceRulesView | null; timeZone?: string }>()
const emit = defineEmits<{ 'update:open': [open: boolean]; saved: [] }>()

const checkIn = ref('')
const checkOut = ref('')
const reason = ref('')
const saving = ref(false)

const reasonValid = computed(() => reason.value.trim().length >= 5)
const canSubmit = computed(() => Boolean(checkIn.value && checkOut.value) && reasonValid.value)

watch(
  () => [props.open, props.day?.date] as const,
  ([open]) => {
    if (!open || !props.day) return
    const record = props.day.record
    const start = props.settings?.shiftStart ?? '09:00'
    const full = props.settings?.fullDayMinutes ?? 480
    checkIn.value = record?.checkInAt ? roundToQuarter(timeInZone(record.checkInAt, props.timeZone)) : start
    checkOut.value = record?.checkOutAt ? roundToQuarter(timeInZone(record.checkOutAt, props.timeZone)) : addMinutesToTime(start, full)
    reason.value = ''
  },
  { immediate: true },
)

async function submit() {
  if (!props.day || !canSubmit.value) return
  saving.value = true
  try {
    await attendanceApi.requestRegularization({
      workDate: props.day.date,
      checkIn: checkIn.value,
      checkOut: checkOut.value,
      reason: reason.value.trim(),
    })
    toast.success('Request sent')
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
        <DialogTitle>Request a correction</DialogTitle>
        <DialogDescription>
          Your team lead, department head or HR will review this. Once approved, the day is updated.
        </DialogDescription>
      </DialogHeader>
      <form v-if="day" class="space-y-3" @submit.prevent="submit">
        <p class="text-sm">
          Day: <span class="font-semibold">{{ dayLabel(day.date) }}</span>
        </p>
        <div class="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <FormField label="Check-in" for="reg-in">
            <TimeField id="reg-in" v-model="checkIn" class="pointer-coarse:h-10" aria-label="Check-in time" />
          </FormField>
          <FormField label="Check-out" for="reg-out" hint="A check-out earlier than check-in counts as the next day.">
            <TimeField id="reg-out" v-model="checkOut" class="pointer-coarse:h-10" aria-label="Check-out time" />
          </FormField>
        </div>
        <FormField label="What happened?" for="reg-reason" :error="reason && !reasonValid ? 'Explain what happened (at least 5 characters)' : null">
          <Textarea id="reg-reason" v-model="reason" rows="3" class="max-sm:min-h-24" maxlength="500" placeholder="For example: I forgot to check out after the client call." />
        </FormField>
        <DialogFooter :class="SHEET_FOOTER_ROW">
          <Button type="button" variant="outline" class="pointer-coarse:h-10" @click="emit('update:open', false)">Cancel</Button>
          <Button type="submit" class="pointer-coarse:h-10" :loading="saving" :disabled="!canSubmit">Send request</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
