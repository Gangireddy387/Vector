<script setup lang="ts">
import { useStorage } from '@vueuse/core'
import { Plus, Sparkles } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FormField from '@/components/common/FormField.vue'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { SelectField, type SelectFieldOption } from '@/components/forms'
import { Switch } from '@/components/ui/switch'
import { useDevice } from '@/composables/useDevice'
import { getErrorMessage } from '@/lib/http'
import type { AutomationAction, AutomationCondition, AutomationRule, AutomationTrigger, ProjectDetail } from '@/types/models'
import { automationApi, type RuleInput } from '../automation.api'
import { describeRule, TRIGGER_OPTIONS } from '../automation.constants'
import RuleActionEditor from './RuleActionEditor.vue'
import RuleConditionEditor from './RuleConditionEditor.vue'

const props = defineProps<{ project: ProjectDetail; rule?: AutomationRule | null; draft?: RuleInput | null }>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ saved: [] }>()

const triggerOptions: SelectFieldOption[] = TRIGGER_OPTIONS.map((option) => ({ value: option.value, label: option.label, description: option.sentence }))
const { isDesktop } = useDevice()

const DEFAULT_SIZE = { width: 960, height: 760 }
const MIN_SIZE = { width: 640, height: 520 }
const savedSize = useStorage('vector.automation.rule-dialog-size', { ...DEFAULT_SIZE })
const size = ref({ ...DEFAULT_SIZE })
let stopResize: (() => void) | null = null

const emptyRule = (): RuleInput => ({ name: '', trigger: 'issue.created', conditions: [], actions: [], enabled: true, description: null })
const form = ref<RuleInput>(emptyRule())
const isSaving = ref(false)
const errorMessage = ref('')

function viewportLimits() {
  const pad = 24
  return {
    maxWidth: Math.max(MIN_SIZE.width, window.innerWidth - pad),
    maxHeight: Math.max(MIN_SIZE.height, window.innerHeight - pad),
  }
}

function clampSize(next: { width: number; height: number }) {
  const { maxWidth, maxHeight } = viewportLimits()
  return {
    width: Math.round(Math.min(maxWidth, Math.max(MIN_SIZE.width, next.width))),
    height: Math.round(Math.min(maxHeight, Math.max(MIN_SIZE.height, next.height))),
  }
}

function applySavedSize() {
  size.value = clampSize(savedSize.value ?? DEFAULT_SIZE)
}

function startResize(event: PointerEvent) {
  if (!isDesktop.value) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  const startX = event.clientX
  const startY = event.clientY
  const start = { ...size.value }
  handle.setPointerCapture(event.pointerId)

  const onMove = (moveEvent: PointerEvent) => {
    // The dialog stays centered, so each edge has to grow twice as fast as the pointer for the corner to follow it.
    size.value = clampSize({
      width: start.width + (moveEvent.clientX - startX) * 2,
      height: start.height + (moveEvent.clientY - startY) * 2,
    })
  }
  const onUp = () => {
    savedSize.value = { ...size.value }
    try {
      handle.releasePointerCapture(event.pointerId)
    } catch {
      /* Capture can already be gone if the pointer left the window. */
    }
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    stopResize = null
  }

  stopResize?.()
  stopResize = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function onWindowResize() {
  if (!open.value || !isDesktop.value) return
  size.value = clampSize(size.value)
}

watch(open, (isOpen) => {
  if (!isOpen) {
    stopResize?.()
    return
  }
  errorMessage.value = ''
  applySavedSize()
  const source = props.rule ?? props.draft
  form.value = source ? (JSON.parse(JSON.stringify({ ...emptyRule(), ...source })) as RuleInput) : emptyRule()
})

watch(isDesktop, () => {
  if (open.value) applySavedSize()
})

if (typeof window !== 'undefined') window.addEventListener('resize', onWindowResize)
onBeforeUnmount(() => {
  stopResize?.()
  if (typeof window !== 'undefined') window.removeEventListener('resize', onWindowResize)
})

const dialogStyle = computed(() =>
  isDesktop.value
    ? {
        width: `${size.value.width}px`,
        height: `${size.value.height}px`,
        maxWidth: 'calc(100vw - 1.5rem)',
        maxHeight: 'calc(100dvh - 1.5rem)',
      }
    : undefined,
)

const preview = computed(() => describeRule(form.value, props.project))

const addCondition = () => form.value.conditions.push({ field: 'type', operator: 'equals', value: null } as AutomationCondition)
const addAction = () => form.value.actions.push({ type: 'assign', params: { strategy: 'least_loaded' } } as AutomationAction)

async function save() {
  if (!form.value.name.trim()) {
    errorMessage.value = 'Give the rule a name'
    return
  }
  if (!form.value.actions.length) {
    errorMessage.value = 'Add at least one action'
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    const payload: RuleInput = { ...form.value, name: form.value.name.trim() }
    if (props.rule) await automationApi.updateRule(props.project.id, props.rule.id, payload)
    else await automationApi.createRule(props.project.id, payload)
    toast.success(props.rule ? 'Rule updated' : 'Rule created — it is live now')
    emit('saved')
    open.value = false
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="flex h-[min(92dvh,48rem)] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] flex-col gap-4 overflow-hidden p-4 sm:max-w-none sm:p-6"
      :style="dialogStyle"
    >
      <DialogHeader class="shrink-0 pr-8">
        <DialogTitle>{{ rule ? 'Edit rule' : 'New automation rule' }}</DialogTitle>
        <DialogDescription>Rules run instantly in the background whenever their trigger happens. Drag the corner to resize.</DialogDescription>
      </DialogHeader>

      <form class="flex min-h-0 flex-1 flex-col gap-4" @submit.prevent="save">
        <div class="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          <div class="grid gap-3 sm:grid-cols-[1fr_auto]">
            <FormField label="Rule name" for="rule-name"><Input id="rule-name" v-model="form.name" placeholder="e.g. Triage urgent bugs" /></FormField>
            <div class="flex items-center gap-2 self-end pb-2 text-sm"><Switch v-model="form.enabled" aria-label="Enabled" /> Enabled</div>
          </div>

          <section class="space-y-2">
            <h3 class="text-xs font-medium text-muted-foreground">When</h3>
            <SelectField
              :model-value="form.trigger"
              :options="triggerOptions"
              aria-label="Trigger"
              @update:model-value="(value) => value && (form.trigger = value as AutomationTrigger)"
            />
          </section>

          <section class="space-y-2">
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-medium text-muted-foreground">If <span class="normal-case">(all must match)</span></h3>
              <Button type="button" variant="ghost" size="xs" @click="addCondition"><Plus /> Condition</Button>
            </div>
            <p v-if="!form.conditions.length" class="text-sm text-muted-foreground">No conditions — the rule runs for every task.</p>
            <RuleConditionEditor
              v-for="(_, index) in form.conditions"
              :key="index"
              v-model="form.conditions[index]"
              :project="project"
              @remove="form.conditions.splice(index, 1)"
            />
          </section>

          <section class="space-y-2">
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-medium text-muted-foreground">Then</h3>
              <Button type="button" variant="ghost" size="xs" @click="addAction"><Plus /> Action</Button>
            </div>
            <p v-if="!form.actions.length" class="text-sm text-muted-foreground">Add what should happen.</p>
            <RuleActionEditor
              v-for="(_, index) in form.actions"
              :key="index"
              v-model="form.actions[index]"
              :index="index"
              :project="project"
              @remove="form.actions.splice(index, 1)"
            />
          </section>

          <div class="flex gap-2 bg-primary/5 p-3 text-sm">
            <Sparkles class="mt-0.5 size-4 shrink-0 text-primary" />
            <p>{{ preview }}</p>
          </div>

          <p v-if="errorMessage" class=" bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{{ errorMessage }}</p>
        </div>

        <DialogFooter class="shrink-0">
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :loading="isSaving">{{ rule ? 'Save rule' : 'Create rule' }}</Button>
        </DialogFooter>
      </form>

      <button
        v-if="isDesktop"
        type="button"
        class="absolute right-0 bottom-0 z-10 flex size-5 cursor-se-resize items-end justify-end p-1 text-muted-foreground hover:text-foreground"
        aria-label="Resize rule editor"
        title="Drag to resize"
        @pointerdown="startResize"
      >
        <span class="block size-2.5 border-r-2 border-b-2 border-current" aria-hidden="true" />
      </button>
    </DialogContent>
  </Dialog>
</template>
