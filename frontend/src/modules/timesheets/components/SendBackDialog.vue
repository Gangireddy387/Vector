<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import FieldLabel from './FieldLabel.vue'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { MAX_REVIEW_NOTE, MIN_REVIEW_NOTE, isValidReviewNote } from '../timesheet-format'

/**
 * Asks the reviewer what to change before a timesheet is sent back. With `count` above one, the same reason goes to
 * every selected person.
 */
const props = defineProps<{ open: boolean; personName: string; loading?: boolean; count?: number }>()
const emit = defineEmits<{ confirm: [note: string]; cancel: [] }>()

const note = ref('')
const trimmed = computed(() => note.value.trim())
const valid = computed(() => isValidReviewNote(note.value))
const several = computed(() => (props.count ?? 1) > 1)

watch(
  () => props.open,
  (open) => {
    if (open) note.value = ''
  },
)

function submit() {
  if (valid.value) emit('confirm', trimmed.value)
}
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => !value && emit('cancel')">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ several ? `Send back ${count} timesheets` : 'Send back for changes' }}</DialogTitle>
        <DialogDescription>
          <template v-if="several">Each of them gets this one note and can edit the week and submit it again.</template>
          <template v-else>{{ personName }} gets this note and can edit the week and submit it again.</template>
        </DialogDescription>
      </DialogHeader>
      <form class="space-y-3" @submit.prevent="submit">
        <div class="space-y-1.5">
          <FieldLabel for="timesheet-send-back-note">What needs to change?</FieldLabel>
          <Textarea
            id="timesheet-send-back-note"
            v-model="note"
            :maxlength="MAX_REVIEW_NOTE"
            rows="4"
            placeholder="For example: Tuesday is missing the client meeting"
          />
          <p class="text-xs text-muted-foreground">At least {{ MIN_REVIEW_NOTE }} characters.</p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" class="pointer-coarse:h-10" :disabled="loading" @click="emit('cancel')">Cancel</Button>
          <Button type="submit" class="pointer-coarse:h-10" :loading="loading" :disabled="!valid">{{ several ? `Send back ${count}` : 'Send back' }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
