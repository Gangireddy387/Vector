<script setup lang="ts">
import { Gift } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import { useSocketEvents } from '@/lib/socket-events'
import { useAuthStore } from '@/modules/auth/auth.store'
import santaImage from '@/assets/secret-santa/santa.svg?url'
import GiftBox from '../components/GiftBox.vue'
import SeasonScheduleForm from '../components/SeasonScheduleForm.vue'
import { secretSantaApi, type AdminDraw, type AdminTeam, type DrawStatus, type EmailStatus, type MyDraw, type SeasonState } from '../secret-santa.api'
import { useSecretSantaSeason } from '../secret-santa.season'

const auth = useAuthStore()
const confirm = useConfirm()
const isAdmin = computed(() => auth.isOrganizationAdmin)
const seasonStore = useSecretSantaSeason()
const season = ref<SeasonState | null>(null)
const seasonEnded = computed(() => Boolean(season.value?.season?.endedAt))

const loadError = ref('')
const busy = ref(false)
const mine = ref<MyDraw[] | null>(null)
const teams = ref<AdminTeam[] | null>(null)
const logs = ref<AdminDraw[]>([])
const reveal = ref<MyDraw | null>(null)
const revealOpen = ref(false)
const revealed = ref(false)
const giftOpening = ref(false)

const EMAIL: Record<EmailStatus, string> = {
  pending: 'Email waiting',
  sent: 'Emailed',
  failed: 'Email failed',
  skipped: 'Check in the app',
}

const STATUS: Record<DrawStatus, { label: string; variant: 'secondary' | 'soft' | 'success' | 'outline' }> = {
  draft: { label: 'Waiting', variant: 'secondary' },
  shuffled: { label: 'Waiting', variant: 'soft' },
  sent: { label: 'Released', variant: 'success' },
  closed: { label: 'Closed', variant: 'outline' },
}

function pendingReveal(draws: MyDraw[]) {
  return draws.find((item) => item.giftFor && !item.confirmedAt) ?? null
}

function openReveal(item: MyDraw) {
  reveal.value = item
  revealed.value = false
  giftOpening.value = false
  revealOpen.value = true
}

function unwrapGift() {
  if (giftOpening.value || revealed.value) return
  giftOpening.value = true
  window.setTimeout(() => {
    revealed.value = true
    giftOpening.value = false
  }, 560)
}

function maybeReveal(draws: MyDraw[]) {
  const next = pendingReveal(draws)
  if (next && !revealOpen.value) openReveal(next)
}

async function load() {
  loadError.value = ''
  try {
    season.value = await secretSantaApi.season()
    seasonStore.apply(season.value)
    mine.value = await secretSantaApi.me()
    if (isAdmin.value) {
      teams.value = await secretSantaApi.admin()
      const ids = [
        ...teams.value.map((team) => team.openDraw?.id).filter((id): id is string => Boolean(id)),
        ...teams.value.flatMap((team) => team.history.map((item) => item.id)),
      ]
      logs.value = await Promise.all(ids.map((id) => secretSantaApi.draw(id)))
    } else {
      teams.value = []
      logs.value = []
    }
    maybeReveal(mine.value)
  } catch (error) {
    loadError.value = getErrorMessage(error)
  }
}

let dueTimer: ReturnType<typeof setTimeout> | null = null

function armDrawReload() {
  if (dueTimer) clearTimeout(dueTimer)
  dueTimer = null
  const drawAt = season.value?.season?.drawAt
  if (!drawAt || season.value?.drawOpen || season.value?.season?.endedAt) return
  const wait = new Date(drawAt).getTime() - Date.now()
  dueTimer = setTimeout(() => {
    void load()
  }, Math.max(0, wait) + 1500)
}

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  if (dueTimer) clearTimeout(dueTimer)
})

useSocketEvents({
  'secret-santa:updated': () => {
    void load()
  },
})

watch(mine, (draws) => {
  if (draws) maybeReveal(draws)
})

watch(
  () => [season.value?.season?.drawAt, season.value?.drawOpen, season.value?.season?.endedAt],
  () => armDrawReload(),
)

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    busy.value = false
  }
}

async function removeHistory(drawId: string, name: string) {
  const ok = await confirm({
    title: `Remove ${name}?`,
    description: 'This closed draw and its response log leave Secret Santa for everyone on the team.',
    confirmLabel: 'Remove',
    destructive: true,
  })
  if (!ok) return
  await run(async () => {
    await secretSantaApi.remove(drawId)
    mine.value = await secretSantaApi.me()
    await load()
    toast.success('Draw removed from history')
  })
}

async function confirmReveal() {
  if (!reveal.value) return
  await run(async () => {
    const next = await secretSantaApi.confirm(reveal.value!.id)
    mine.value = (mine.value ?? []).map((item) => (item.id === next.id ? next : item))
    reveal.value = next
    revealOpen.value = false
    revealed.value = false
    if (isAdmin.value) await load()
    const leftover = pendingReveal(mine.value ?? [])
    if (leftover) openReveal(leftover)
  })
}

function onRevealOpen(open: boolean) {
  if (!open && reveal.value && !reveal.value.confirmedAt) return
  revealOpen.value = open
}

function memberTitle(item: MyDraw) {
  if (item.giftFor && !item.confirmedAt) return 'Your match is ready'
  if (item.giftFor) return item.giftFor.name
  return 'Match pending'
}

function memberDetail(item: MyDraw) {
  if (item.giftFor && !item.confirmedAt) return 'Open the reveal, then confirm you have seen it.'
  if (item.giftFor) return 'Only you can see who you are gifting.'
  return 'Your match opens at the scheduled draw time.'
}
</script>

<template>
  <PageFrame>
    <section class="santa-hero overflow-hidden rounded-2xl border border-[#e7d7c4] bg-[#14261d] text-[#fffaf3] shadow-soft">
      <div class="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div class="max-w-xl">
          <p class="text-[11px] font-semibold tracking-[0.16em] text-[#f5d08a] uppercase">Secret Santa</p>
          <h1 class="mt-2 text-2xl font-semibold tracking-tight sm:text-[28px]">Your gift is waiting</h1>
          <p class="mt-2 text-sm leading-6 text-[#d6d3cd]">
            {{
              isAdmin
                ? 'Secret Santa is once a year. Set the draw time, and choose email or the app. The shuffle never gives anyone their own name.'
                : season?.season && !season.drawOpen
                  ? `The draw is on ${season.season.date} at ${season.season.time}.`
                  : 'Open your gift here. Only you can see who you are gifting.'
            }}
          </p>
        </div>
        <img :src="santaImage" alt="Santa holding a gift" class="santa-float mx-auto h-44 w-44 sm:mx-0 sm:h-48 sm:w-48" />
      </div>
    </section>

    <div v-if="loadError && mine === null" class="rounded-xl border border-border bg-card p-4 shadow-soft">
      <p class="text-sm font-medium">Couldn’t load Secret Santa</p>
      <p class="mt-1 text-[13px] text-muted-foreground">{{ loadError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="load">Try again</Button>
    </div>

    <div v-else-if="mine === null" class="space-y-3" aria-busy="true" aria-label="Loading Secret Santa">
      <Skeleton class="h-48 rounded-xl" />
      <Skeleton class="h-40 rounded-xl" />
    </div>

    <template v-else>
      <SeasonScheduleForm v-if="isAdmin" :season="season" @saved="season = $event; void load()" />
      <EmptyState
        v-if="!isAdmin && season?.season && !season.drawOpen"
        class="rounded-xl border border-border/70 bg-card shadow-soft"
        :icon="Gift"
        title="Secret Santa is scheduled"
        :description="`Come back on ${season.season.date} at ${season.season.time}. The draw is on the calendar.`"
      />
      <EmptyState
        v-if="!mine.length && (isAdmin || season?.drawOpen || !season?.season)"
        class="rounded-xl border border-border/70 bg-card shadow-soft"
        :icon="Gift"
        :title="seasonEnded ? 'This year is finished' : 'No match yet'"
        :description="
          seasonEnded
            ? 'Secret Santa was cancelled. An admin can schedule the draw again.'
            : season?.drawOpen
              ? 'The draw time has arrived. Your match appears here for you only.'
              : 'When the scheduled draw time arrives, your match appears here.'
        "
      />

      <section v-for="item in mine" :key="item.id" class="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,0.8fr)]">
        <article class="overflow-hidden rounded-2xl border border-[#e7d7c4] bg-[#fffaf3] p-5 shadow-soft sm:p-6 dark:border-border dark:bg-card">
          <div class="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <div class="relative flex h-44 w-40 shrink-0 items-center justify-center">
              <GiftBox :shake="Boolean(item.giftFor && !item.confirmedAt)" />
            </div>
            <div class="min-w-0 flex-1 text-center sm:text-left">
              <p class="text-[12px] font-medium tracking-[0.08em] text-[#9f1239] uppercase">
                {{ item.giftFor && item.confirmedAt ? 'You are gifting' : item.teamName }}
              </p>
              <div v-if="item.giftFor && item.confirmedAt" class="mt-2 flex items-center justify-center gap-3 sm:justify-start">
                <UserAvatar
                  :user="{ id: item.giftFor.id, name: item.giftFor.name, email: '', avatarColor: item.giftFor.avatarColor, avatarUrl: item.giftFor.avatarUrl }"
                  size="lg"
                />
                <h2 class="truncate text-[28px] leading-tight font-semibold tracking-tight">{{ memberTitle(item) }}</h2>
              </div>
              <h2 v-else class="mt-1 truncate text-[28px] leading-tight font-semibold tracking-tight">{{ memberTitle(item) }}</h2>
              <p class="mt-2 text-[13px] text-muted-foreground">{{ memberDetail(item) }}</p>
              <Button v-if="item.giftFor && !item.confirmedAt" class="mt-4" variant="brand" @click="openReveal(item)">
                Open your gift
              </Button>
            </div>
          </div>
        </article>

        <aside class="rounded-xl border border-border/70 bg-card p-5 shadow-soft">
          <p class="text-sm font-medium">Draw details</p>
          <dl class="mt-4 space-y-3 text-[13px]">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Team</dt>
              <dd class="font-medium">{{ item.teamName }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Status</dt>
              <dd><Badge :variant="STATUS[item.status].variant">{{ STATUS[item.status].label }}</Badge></dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Visible to</dt>
              <dd class="font-medium">Only you</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">Confirmed</dt>
              <dd class="font-medium">{{ item.confirmedAt ? 'Yes' : item.giftFor ? 'Not yet' : 'After the draw time' }}</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section v-if="isAdmin" class="space-y-3">
        <div>
          <h2 class="text-sm font-medium">Who has seen their match</h2>
          <p class="text-[13px] text-muted-foreground">Matches go out at the scheduled time. This log shows who has confirmed.</p>
        </div>
        <article v-for="item in logs" :key="item.id" class="space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-soft">
          <div class="flex items-center justify-between gap-3">
            <p class="font-medium">{{ item.team.name }}</p>
            <Badge :variant="STATUS[item.status].variant">{{ STATUS[item.status].label }}</Badge>
          </div>
          <div v-if="item.status === 'sent' || item.status === 'closed'" class="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60">
            <div v-for="row in item.participants" :key="row.user?.id ?? row.email" class="flex items-center gap-3 px-3 py-2.5">
              <UserAvatar :user="row.user" size="sm" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">{{ row.user?.name }}</p>
                <p class="text-[12px] text-muted-foreground">{{ EMAIL[row.emailStatus] }}</p>
              </div>
              <Badge :variant="row.confirmedAt ? 'success' : 'secondary'">{{ row.confirmedAt ? 'Confirmed' : 'Waiting' }}</Badge>
            </div>
          </div>
          <p v-else class="text-[13px] text-muted-foreground">The response log appears after the scheduled draw time.</p>
          <Button v-if="item.status === 'closed'" variant="outline" size="sm" :disabled="busy" @click="removeHistory(item.id, item.name)">
            Remove from history
          </Button>
        </article>
        <p v-if="teams && !logs.length" class="text-[13px] text-muted-foreground">
          {{ seasonEnded ? 'No response log is left. The draw can be scheduled again.' : 'The response log appears after the scheduled draw time.' }}
        </p>
      </section>
    </template>

    <Dialog :open="revealOpen" @update:open="onRevealOpen">
      <DialogContent hide-close @escape-key-down.prevent>
        <DialogHeader>
          <DialogTitle>{{ revealed ? 'You are gifting' : 'Your match is sealed' }}</DialogTitle>
          <DialogDescription>
            {{ revealed ? 'Only you can see this name. Keep it to yourself.' : 'Open it once. Only you will see this name.' }}
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col items-center gap-3 py-2 text-center">
          <img :src="santaImage" alt="Santa holding a gift" class="santa-float h-24 w-24" />
          <div class="flex h-44 items-end justify-center">
            <GiftBox :open="revealed || giftOpening" :shake="!revealed && !giftOpening" />
          </div>
          <template v-if="revealed && reveal?.giftFor">
            <UserAvatar
              class="gift-pop"
              :user="{ id: reveal.giftFor.id, name: reveal.giftFor.name, email: '', avatarColor: reveal.giftFor.avatarColor, avatarUrl: reveal.giftFor.avatarUrl }"
              size="xl"
            />
            <p class="gift-pop text-2xl font-semibold tracking-tight">{{ reveal.giftFor.name }}</p>
          </template>
        </div>
        <DialogFooter>
          <Button v-if="!revealed" variant="brand" class="w-full" :disabled="giftOpening" @click="unwrapGift">Open the gift</Button>
          <Button v-else variant="brand" class="w-full" :disabled="busy" @click="confirmReveal">I’ve seen my match</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </PageFrame>
</template>

<style scoped>
.santa-float {
  animation: santa-float 3.4s ease-in-out infinite;
}
.gift-pop {
  animation: gift-pop 480ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
@keyframes santa-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}
@keyframes gift-pop {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.92);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .santa-float,
  .gift-pop {
    animation: none;
  }
}
</style>
