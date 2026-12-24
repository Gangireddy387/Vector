<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { DateTimePicker } from '@/components/forms'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import { useAuthStore } from '@/modules/auth/auth.store'
import { secretSantaApi, type SeasonState } from '../secret-santa.api'
import { useSecretSantaSeason } from '../secret-santa.season'

const props = defineProps<{ season: SeasonState | null }>()
const emit = defineEmits<{ saved: [SeasonState] }>()

const auth = useAuthStore()
const confirm = useConfirm()
const seasonStore = useSecretSantaSeason()
const when = ref('')
const sendEmail = ref(false)
const busy = ref(false)

const open = computed(() => Boolean(props.season?.season && !props.season.season.endedAt))
const label = computed(() => {
  const season = props.season?.season
  if (!season || season.endedAt) return 'Secret Santa happens once a year. Set the draw date and time, and it goes on everyone’s calendar. Cancel removes it for everyone, and you can schedule it again.'
  return season.emailMembers
    ? `Draw is set for ${season.date} at ${season.time}. At that time each person is emailed their match and can also open it in the app.`
    : `Draw is set for ${season.date} at ${season.time}. At that time each person checks their match in the app. No match email is sent.`
})

watch(
  () => props.season?.season,
  (season) => {
    when.value = season && !season.endedAt ? `${season.date}T${season.time}` : ''
    sendEmail.value = Boolean(season && !season.endedAt && season.emailMembers)
  },
  { immediate: true },
)

async function save() {
  const [date, time] = when.value.split('T')
  if (!date || !time) {
    toast.error('Choose the draw date and time')
    return
  }
  busy.value = true
  try {
    const next = await secretSantaApi.schedule(date, time.slice(0, 5), sendEmail.value)
    seasonStore.apply(next)
    emit('saved', next)
    toast.success('Secret Santa is on the calendar', { description: `${date} at ${time.slice(0, 5)}` })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    busy.value = false
  }
}

async function cancelDraw() {
  const ok = await confirm({
    title: 'Cancel Secret Santa?',
    description: 'This removes the draw, the matches, and the calendar event for everyone. You can schedule it again after that.',
    confirmLabel: 'Cancel draw',
    destructive: true,
  })
  if (!ok) return
  busy.value = true
  try {
    const next = await secretSantaApi.endSeason()
    seasonStore.apply(next)
    emit('saved', next)
    toast.success('Secret Santa was removed for everyone')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-soft">
    <div>
      <h2 class="text-sm font-medium">Yearly draw</h2>
      <p class="mt-1 text-[13px] leading-5 text-muted-foreground">{{ label }}</p>
      <p class="mt-1 text-[12px] text-muted-foreground">Times use {{ auth.user?.timezone || 'your' }} time.</p>
    </div>
    <div class="space-y-3">
      <DateTimePicker v-model="when" class="sm:max-w-xs" :clearable="false" placeholder="Draw date and time" />
      <div class="space-y-2">
        <p class="text-sm font-medium">How people get their match</p>
        <div class="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            class="rounded-lg border px-3 py-2.5 text-left"
            :class="sendEmail ? 'border-primary bg-primary/5' : 'border-border/70'"
            :disabled="busy"
            @click="sendEmail = true"
          >
            <span class="block text-sm font-medium">Send email</span>
            <span class="mt-0.5 block text-[12px] text-muted-foreground">At the draw time, each person is emailed who they gift. They can also open it in the app.</span>
          </button>
          <button
            type="button"
            class="rounded-lg border px-3 py-2.5 text-left"
            :class="!sendEmail ? 'border-primary bg-primary/5' : 'border-border/70'"
            :disabled="busy"
            @click="sendEmail = false"
          >
            <span class="block text-sm font-medium">Check in the app</span>
            <span class="mt-0.5 block text-[12px] text-muted-foreground">No match email is sent. Each person opens Secret Santa to see only their own match.</span>
          </button>
        </div>
      </div>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button variant="brand" :disabled="busy || !when" @click="save">Save</Button>
        <Button v-if="open || season?.season?.endedAt" variant="outline" :disabled="busy" @click="cancelDraw">Cancel</Button>
      </div>
    </div>
  </section>
</template>
