<script setup lang="ts">
import { Check, Gift, Lock, Mail, Shuffle, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/composables/useConfirm'
import { formatDate } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { useAuthStore } from '@/modules/auth/auth.store'
import santaImage from '@/assets/secret-santa/santa.svg?url'
import GiftBox from '../components/GiftBox.vue'
import { secretSantaApi, type AdminDraw, type AdminTeam, type DrawStatus, type EmailStatus, type MyDraw } from '../secret-santa.api'

const auth = useAuthStore()
const confirm = useConfirm()
const isAdmin = computed(() => auth.isOrganizationAdmin)

const loadError = ref('')
const busy = ref(false)
const mine = ref<MyDraw[] | null>(null)
const teams = ref<AdminTeam[] | null>(null)
const draw = ref<AdminDraw | null>(null)
const selected = ref<string[]>([])
const sendEmail = ref(true)
const reveal = ref<MyDraw | null>(null)
const revealOpen = ref(false)
const revealed = ref(false)
const giftOpening = ref(false)

const STATUS: Record<DrawStatus, { label: string; variant: 'secondary' | 'soft' | 'success' | 'outline' }> = {
  draft: { label: 'Choosing people', variant: 'secondary' },
  shuffled: { label: 'Sealed', variant: 'soft' },
  sent: { label: 'Released', variant: 'success' },
  closed: { label: 'Closed', variant: 'outline' },
}

const EMAIL: Record<EmailStatus, string> = {
  pending: 'Email waiting',
  sent: 'Emailed',
  failed: 'Email failed',
  skipped: 'Seen in the app',
}

const chosen = computed(() => new Set(selected.value))
const canEdit = computed(() => draw.value && ['draft', 'shuffled'].includes(draw.value.status))
const confirmedCount = computed(() => draw.value?.participants.filter((row) => row.confirmedAt).length ?? 0)
const waitingCount = computed(() => (draw.value?.participants.length ?? 0) - confirmedCount.value)
const unsentCount = computed(() => draw.value?.participants.filter((row) => row.emailStatus !== 'sent').length ?? 0)
const progress = computed(() => {
  const total = draw.value?.participants.length ?? 0
  return total ? Math.round((confirmedCount.value / total) * 100) : 0
})

function applyDraw(next: AdminDraw) {
  draw.value = next
  selected.value = next.participants.map((row) => row.user?.id).filter((id): id is string => Boolean(id))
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
    mine.value = await secretSantaApi.me()
    if (isAdmin.value) teams.value = await secretSantaApi.admin()
    else teams.value = []
    if (draw.value) applyDraw(await secretSantaApi.draw(draw.value.id))
    maybeReveal(mine.value)
  } catch (error) {
    loadError.value = getErrorMessage(error)
  }
}

onMounted(load)

watch(mine, (draws) => {
  if (draws) maybeReveal(draws)
})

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

async function openDraw(drawId: string) {
  await run(async () => applyDraw(await secretSantaApi.draw(drawId)))
}

async function startDraw(team: AdminTeam) {
  await run(async () => {
    applyDraw(await secretSantaApi.create(team.id))
    teams.value = await secretSantaApi.admin()
  })
}

function toggle(userId: string, on: boolean) {
  const next = new Set(selected.value)
  if (on) next.add(userId)
  else next.delete(userId)
  selected.value = [...next]
}

async function savePeople() {
  if (!draw.value) return
  await run(async () => applyDraw(await secretSantaApi.setParticipants(draw.value!.id, selected.value)))
}

async function shuffle() {
  if (!draw.value) return
  await run(async () => {
    applyDraw(await secretSantaApi.shuffle(draw.value!.id))
    mine.value = await secretSantaApi.me()
  })
}

async function release() {
  if (!draw.value) return
  await run(async () => {
    applyDraw(await secretSantaApi.send(draw.value!.id, sendEmail.value))
    mine.value = await secretSantaApi.me()
    teams.value = await secretSantaApi.admin()
    toast.success(sendEmail.value ? 'Matches released and emailed' : 'Matches released in the app')
  })
}

async function emailNow() {
  if (!draw.value) return
  await run(async () => {
    applyDraw(await secretSantaApi.resend(draw.value!.id))
    toast.success('Matches emailed')
  })
}

async function close() {
  if (!draw.value) return
  await run(async () => {
    applyDraw(await secretSantaApi.close(draw.value!.id))
    teams.value = await secretSantaApi.admin()
  })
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
    if (draw.value?.id === drawId) {
      draw.value = null
      selected.value = []
    }
    mine.value = await secretSantaApi.me()
    teams.value = await secretSantaApi.admin()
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
    if (draw.value) applyDraw(await secretSantaApi.draw(draw.value.id))
    const leftover = pendingReveal(mine.value ?? [])
    if (leftover) openReveal(leftover)
  })
}

function onRevealOpen(open: boolean) {
  if (!open && reveal.value && !reveal.value.confirmedAt) return
  revealOpen.value = open
}

function backToTeams() {
  draw.value = null
  selected.value = []
}

function memberTitle(item: MyDraw) {
  if (item.status === 'shuffled') return 'Your draw is sealed'
  if (item.giftFor && !item.confirmedAt) return 'Your match is ready'
  if (item.giftFor) return item.giftFor.name
  return 'Match pending'
}

function memberDetail(item: MyDraw) {
  if (item.status === 'shuffled') return 'Your match appears here when the admin releases the draw.'
  if (item.giftFor && !item.confirmedAt) return 'Open the reveal, then confirm you have seen it.'
  return 'Only you can see who you are gifting.'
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
                ? 'Run the team draw, then let each person open only their own gift.'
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
      <EmptyState
        v-if="!mine.length"
        class="rounded-xl border border-border/70 bg-card shadow-soft"
        :icon="Gift"
        title="No match yet"
        description="When your team’s Secret Santa starts, the draw appears here. Your match stays hidden until the admin releases it."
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
              <dd class="font-medium">{{ item.confirmedAt ? 'Yes' : item.giftFor ? 'Not yet' : 'After release' }}</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section v-if="isAdmin" class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-medium">{{ draw ? draw.team.name : 'Teams' }}</h2>
            <p class="text-[13px] text-muted-foreground">
              {{ draw ? 'Run this draw, then watch who has confirmed.' : 'Start a team draw, then release matches when the shuffle is ready.' }}
            </p>
          </div>
          <Button v-if="draw" variant="ghost" size="sm" @click="backToTeams">All teams</Button>
        </div>

        <template v-if="!draw">
          <EmptyState
            v-if="teams && !teams.length"
            class="rounded-xl border border-border/70 bg-card shadow-soft"
            :icon="Gift"
            title="No teams yet"
            description="Create a team with at least 3 people who have an email, then start a draw."
          />
          <article
            v-for="team in teams ?? []"
            :key="team.id"
            class="space-y-4 rounded-xl border border-border/70 bg-card p-4 shadow-soft"
          >
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Gift class="size-4" />
                </div>
                <div class="min-w-0">
                  <p class="truncate font-medium">{{ team.name }}</p>
                  <p class="text-[13px] text-muted-foreground">
                    {{ team.departmentName || 'Team' }} · {{ team.eligibleCount }} {{ team.eligibleCount === 1 ? 'person' : 'people' }} with email
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-2">
                <Badge v-if="team.openDraw" :variant="STATUS[team.openDraw.status].variant">{{ STATUS[team.openDraw.status].label }}</Badge>
                <Button v-if="team.openDraw" variant="brand" size="sm" :disabled="busy" @click="openDraw(team.openDraw.id)">Open draw</Button>
                <Button v-else variant="brand" size="sm" :disabled="busy || team.eligibleCount < 3" @click="startDraw(team)">Start draw</Button>
              </div>
            </div>
            <div v-if="team.history?.length" class="space-y-2 border-t border-border/60 pt-3">
              <p class="text-[13px] font-medium">History</p>
              <div
                v-for="item in team.history"
                :key="item.id"
                class="flex flex-col gap-2 rounded-lg bg-muted/50 px-3 py-2.5 sm:flex-row sm:items-center"
              >
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm">{{ item.name }}</p>
                  <p class="text-[12px] text-muted-foreground">Closed {{ formatDate(item.closedAt) }}</p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" :disabled="busy" @click="openDraw(item.id)">Response log</Button>
                  <Button variant="outline" size="sm" :disabled="busy" @click="removeHistory(item.id, item.name)">
                    <Trash2 />
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          </article>
          <p v-if="teams?.some((team) => !team.openDraw && team.eligibleCount < 3)" class="text-[13px] text-muted-foreground">
            A team needs at least 3 members with an email before a draw can start.
          </p>
        </template>

        <div v-else class="overflow-hidden rounded-xl border border-border/70 bg-card shadow-soft">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 sm:px-5">
            <div>
              <p class="text-sm font-medium">{{ draw.name }}</p>
              <p class="text-[13px] text-muted-foreground">{{ draw.team.departmentName || draw.team.name }}</p>
            </div>
            <Badge :variant="STATUS[draw.status].variant">{{ STATUS[draw.status].label }}</Badge>
          </div>

          <div class="space-y-5 p-4 sm:p-5">
            <div v-if="canEdit" class="space-y-2">
              <div class="flex items-center justify-between gap-3">
                <p class="text-sm font-medium">People in this draw</p>
                <p class="text-[12px] text-muted-foreground">{{ selected.length }} selected</p>
              </div>
              <label
                v-for="person in draw.eligible"
                :key="person.id"
                class="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50"
              >
                <Checkbox :model-value="chosen.has(person.id)" :disabled="busy" @update:model-value="toggle(person.id, $event === true)" />
                <UserAvatar :user="person" size="sm" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm">{{ person.name }}</span>
                  <span class="block truncate text-[12px] text-muted-foreground">{{ person.email }}</span>
                </span>
              </label>
              <p v-for="person in draw.skipped" :key="person.id" class="px-1 text-[13px] text-muted-foreground">
                {{ person.name }} is left out: {{ person.reason }}.
              </p>
              <Button variant="outline" size="sm" :disabled="busy || selected.length < 3" @click="savePeople">Save people</Button>
            </div>

            <div v-if="draw.status !== 'draft'" class="flex items-start gap-3 rounded-lg border border-border/70 bg-muted/40 px-3 py-3">
              <Lock class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div>
                <p class="text-sm font-medium">The matches are sealed</p>
                <p class="mt-1 text-[13px] leading-5 text-muted-foreground">
                  {{
                    draw.status === 'shuffled'
                      ? 'Nobody, including admins, can see who gifts whom. Members can see this draw now. Each match opens only after you release it.'
                      : 'Nobody, including admins, can see who gifts whom. Each person reveals only their own match.'
                  }}
                </p>
              </div>
            </div>

            <div v-if="draw.status === 'shuffled'" class="rounded-lg border border-border/70 px-3 py-3">
              <div class="flex items-start justify-between gap-4">
                <div class="flex items-start gap-3">
                  <Mail class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p class="text-sm font-medium">Email the matches</p>
                    <p class="mt-1 text-[13px] leading-5 text-muted-foreground">
                      Optional. Turn this off to release in the app only. Members can still reveal their match here.
                    </p>
                  </div>
                </div>
                <Switch id="secret-santa-email" v-model="sendEmail" :disabled="busy" />
              </div>
            </div>

            <div v-if="draw.status === 'sent' || draw.status === 'closed'" class="space-y-3">
              <div class="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p class="text-sm font-medium">Who has seen their match</p>
                  <p class="text-[13px] text-muted-foreground">{{ confirmedCount }} confirmed · {{ waitingCount }} still waiting</p>
                </div>
                <p class="text-sm font-medium tabular-nums">{{ progress }}%</p>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full bg-primary transition-[width]" :style="{ width: progress + '%' }" />
              </div>
              <div class="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60">
                <div v-for="row in draw.participants" :key="row.user?.id ?? row.email" class="flex items-center gap-3 px-3 py-2.5">
                  <UserAvatar :user="row.user" size="sm" />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{{ row.user?.name }}</p>
                    <p class="text-[12px] text-muted-foreground">{{ EMAIL[row.emailStatus] }}</p>
                  </div>
                  <Badge :variant="row.confirmedAt ? 'success' : 'secondary'">
                    <Check v-if="row.confirmedAt" />
                    {{ row.confirmedAt ? 'Confirmed' : 'Waiting' }}
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <div class="flex flex-col gap-3 border-t border-border/60 bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p class="text-[13px] text-muted-foreground">
              <template v-if="draw.status === 'draft'">Choose at least 3 people, then shuffle.</template>
              <template v-else-if="draw.status === 'shuffled'">
                {{ sendEmail ? 'Release will email each person and open the match in the app.' : 'Release will open each match in the app. No email will be sent.' }}
              </template>
              <template v-else-if="draw.status === 'sent' && unsentCount">
                Matches are open in the app. Email is still optional.
              </template>
              <template v-else-if="draw.status === 'sent'">Close the draw when the team is done.</template>
              <template v-else>This closed draw stays in history until you remove it.</template>
            </p>
            <div class="flex flex-wrap gap-2">
              <Button v-if="canEdit" variant="outline" :disabled="busy" @click="shuffle">
                <Shuffle />
                {{ draw.status === 'shuffled' ? 'Shuffle again' : 'Shuffle' }}
              </Button>
              <Button v-if="draw.status === 'shuffled'" variant="brand" :disabled="busy" @click="release">Release matches</Button>
              <Button v-if="draw.status === 'sent' && unsentCount" variant="brand" :disabled="busy" @click="emailNow">
                <Mail />
                Email {{ unsentCount }} {{ unsentCount === 1 ? 'person' : 'people' }}
              </Button>
              <Button v-if="draw.status === 'sent'" variant="outline" :disabled="busy" @click="close">Close draw</Button>
              <Button v-if="draw.status === 'closed'" variant="outline" :disabled="busy" @click="removeHistory(draw.id, draw.name)">
                <Trash2 />
                Remove from history
              </Button>
            </div>
          </div>
        </div>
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
