<script setup lang="ts">
import { Check, Undo2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { MAX_REVIEW_NOTE, MIN_REVIEW_NOTE, isValidReviewNote } from '../timesheet-format'
import FieldLabel from './FieldLabel.vue'

export type Decision = 'approve' | 'send_back'

/**
 * The reviewer's decision on a submitted week: two radio cards (Approve, Send back), a required reason when sending
 * back, and the Cancel / confirm footer. The confirm button follows the choice. Nothing is chosen at first, so a
 * decision is never made by accident. `confirm` gives the decision and the reason (empty when approving).
 *
 * It stays at the foot of the panel; on a short phone it scrolls on its own so the week above keeps some room.
 */
const props = defineProps<{ personName: string; busy?: boolean }>()
const emit = defineEmits<{ confirm: [decision: Decision, note: string]; cancel: [] }>()

const OPTIONS: Array<{ value: Decision; title: string; description: string; icon: typeof Check }> = [
  { value: 'approve', title: 'Approve', description: 'The hours are final and go to payroll.', icon: Check },
  { value: 'send_back', title: 'Send back', description: 'They edit the week and submit it again.', icon: Undo2 },
]
const TONES: Record<Decision, { on: string; icon: string }> = {
  approve: { on: 'border-success/60 bg-success/10 ring-1 ring-success/40', icon: 'bg-success text-success-foreground' },
  send_back: { on: 'border-warning/70 bg-warning/12 ring-1 ring-warning/40', icon: 'bg-warning text-warning-foreground' },
}

const decision = ref<Decision | null>(null)
const note = ref('')
const radios = ref<HTMLButtonElement[]>([])

const noteValid = computed(() => isValidReviewNote(note.value))
const canConfirm = computed(() => decision.value === 'approve' || (decision.value === 'send_back' && noteValid.value))
const confirmLabel = computed(() => (decision.value === 'approve' ? 'Approve timesheet' : decision.value === 'send_back' ? 'Send back' : 'Confirm decision'))

function choose(value: Decision) {
  if (!props.busy) decision.value = value
}

/** Radio groups move with the arrow keys; the one that gets focus is the one that is chosen. */
function onKey(event: KeyboardEvent, index: number) {
  const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0
  if (!step) return
  event.preventDefault()
  const next = (index + step + OPTIONS.length) % OPTIONS.length
  choose(OPTIONS[next]!.value)
  radios.value[next]?.focus()
}

function submit() {
  if (!canConfirm.value || props.busy || !decision.value) return
  emit('confirm', decision.value, decision.value === 'send_back' ? note.value.trim() : '')
}
</script>

<template>
  <section class="max-h-[58dvh] space-y-3 overflow-y-auto border-t border-border/70 bg-card px-3 pt-3 pb-safe sm:px-4" aria-labelledby="timesheet-decision-heading">
    <h3 id="timesheet-decision-heading" class="text-sm font-semibold">Your decision</h3>

    <div role="radiogroup" aria-labelledby="timesheet-decision-heading" class="grid grid-cols-2 gap-2">
      <button
        v-for="(option, index) in OPTIONS"
        :key="option.value"
        :ref="(el) => { if (el) radios[index] = el as HTMLButtonElement }"
        type="button"
        role="radio"
        :aria-checked="decision === option.value"
        :tabindex="decision === option.value || (decision === null && index === 0) ? 0 : -1"
        :disabled="busy"
        :class="
          cn(
            'flex items-start gap-2.5 rounded-xl border p-2.5 text-start transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none disabled:opacity-60 sm:p-3',
            decision === option.value ? TONES[option.value].on : 'border-border bg-card hover:bg-muted/50',
          )
        "
        @click="choose(option.value)"
        @keydown="onKey($event, index)"
      >
        <span
          :class="cn('mt-px flex size-6 shrink-0 items-center justify-center rounded-full', decision === option.value ? TONES[option.value].icon : 'bg-muted text-muted-foreground')"
          aria-hidden="true"
        >
          <component :is="option.icon" class="size-3.5" />
        </span>
        <span class="min-w-0">
          <span class="block text-sm font-medium">{{ option.title }}</span>
          <span class="mt-0.5 block text-xs text-muted-foreground max-sm:hidden">{{ option.description }}</span>
        </span>
      </button>
    </div>

    <div v-if="decision === 'send_back'" class="space-y-1.5">
      <FieldLabel for="timesheet-review-note">What needs to change? <span class="text-destructive" aria-hidden="true">*</span></FieldLabel>
      <Textarea
        id="timesheet-review-note"
        v-model="note"
        :maxlength="MAX_REVIEW_NOTE"
        :disabled="busy"
        :aria-invalid="note.length > 0 && !noteValid"
        aria-required="true"
        aria-describedby="timesheet-review-note-hint"
        rows="3"
        placeholder="For example: Tuesday is missing the client meeting"
      />
      <p id="timesheet-review-note-hint" class="text-xs text-muted-foreground">
        Required, at least {{ MIN_REVIEW_NOTE }} characters. {{ personName }} sees this note and can submit the week again.
      </p>
    </div>
    <p v-else-if="decision === 'approve'" class="text-xs text-muted-foreground">{{ personName }} is told the week was approved.</p>

    <div class="flex gap-2 pb-3 sm:justify-end">
      <Button variant="outline" class="h-10 max-sm:flex-1 sm:pointer-fine:h-8" :disabled="busy" @click="emit('cancel')">Cancel</Button>
      <Button
        class="h-10 max-sm:flex-[1.4] sm:pointer-fine:h-8"
        :variant="decision === 'send_back' ? 'destructive' : 'default'"
        :loading="busy"
        :disabled="!canConfirm || busy"
        @click="submit"
      >
        <component :is="decision === 'send_back' ? Undo2 : Check" /> {{ confirmLabel }}
      </Button>
    </div>
  </section>
</template>
