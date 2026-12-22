<script setup lang="ts">
import { ChevronDown, ExternalLink, LogOut, MapPin, Monitor, Smartphone, Tablet } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/composables/useConfirm'
import { formatDateTime, timeAgo } from '@/lib/format'
import { getErrorMessage } from '@/lib/http'
import { authApi, type SessionInfo } from '@/modules/auth/auth.api'
import { useAuthStore } from '@/modules/auth/auth.store'

/** Every browser/device signed in to this account: where, on what, and a "Sign out" for each. */
const auth = useAuthStore()
const confirm = useConfirm()
const sessions = ref<SessionInfo[] | null>(null)
const loadError = ref('')
const busyId = ref<string | null>(null)
const openId = ref<string | null>(null)
const isSigningOutOthers = ref(false)

const others = computed(() => (sessions.value ?? []).filter((session) => !session.current))

const METHOD_LABEL: Record<string, string> = { password: 'Password', google: 'Google', microsoft: 'Microsoft', oidc: 'Single sign-on' }

const iconFor = (session: SessionInfo) =>
  session.deviceType === 'mobile' ? Smartphone : session.deviceType === 'tablet' ? Tablet : Monitor

const uniqueJoin = (parts: Array<string | null | undefined>) =>
  parts.filter((part): part is string => Boolean(part)).filter((part, index, all) => part !== all[index - 1]).join(', ')

/** Place a person can recognise: area, city and region, or the network city when the device did not share a location. */
function place(session: SessionInfo) {
  const device = session.deviceLocation
  if (device?.status === 'granted') {
    const line = uniqueJoin([device.locality || device.street, device.city, device.region])
    if (line) return line
    if (device.city || device.region) return uniqueJoin([device.city, device.region, device.country])
  }
  return session.location?.label || null
}

function mapLink(session: SessionInfo) {
  const device = session.deviceLocation
  if (device?.status !== 'granted' || device.latitude == null || device.longitude == null) return null
  return `https://www.google.com/maps/search/?api=1&query=${device.latitude},${device.longitude}`
}

type Fact = { label: string; value: string; mono?: boolean }

function sessionFacts(session: SessionInfo): Fact[] {
  const rows: Array<Fact | null> = [
    place(session) ? { label: 'Location', value: place(session)! } : null,
    session.publicIp || session.systemIp ? { label: 'IP address', value: session.publicIp ?? session.systemIp!, mono: true } : null,
    session.location?.isp ? { label: 'Network', value: session.location.isp } : null,
    session.method ? { label: 'Signed in with', value: METHOD_LABEL[session.method] ?? session.method } : null,
    { label: 'Signed in', value: formatDateTime(session.createdAt) },
    { label: 'Last active', value: session.current ? 'Now' : formatDateTime(session.lastActiveAt) },
  ]
  return rows.filter((row): row is Fact => Boolean(row?.value))
}

async function load() {
  loadError.value = ''
  try {
    sessions.value = await auth.listSessions()
  } catch (error) {
    sessions.value = []
    loadError.value = getErrorMessage(error)
    toast.error(loadError.value)
  }
}

onMounted(() => void load())

const toggle = (id: string) => (openId.value = openId.value === id ? null : id)

/** What a person can recognise a device by when asked to confirm. */
const describe = (session: SessionInfo) =>
  [session.device, place(session), session.publicIp ?? session.systemIp].filter(Boolean).join(' · ')

async function signOut(session: SessionInfo) {
  const ok = await confirm({
    title: `Sign out ${session.device}?`,
    description: `${describe(session)}. That device will be signed out right away and will need your password to get back in.`,
    confirmLabel: 'Sign out',
    destructive: true,
  })
  if (!ok) return
  busyId.value = session.id
  try {
    await authApi.revokeSession(session.id)
    sessions.value = (sessions.value ?? []).filter((item) => item.id !== session.id)
    toast.success('Device signed out', { description: describe(session) })
  } catch (error) {
    toast.error(getErrorMessage(error))
    await load()
  } finally {
    busyId.value = null
  }
}

async function signOutOthers() {
  const ok = await confirm({
    title: 'Sign out all other devices?',
    description: 'Every device except this one will be signed out right away.',
    confirmLabel: 'Sign out others',
    destructive: true,
  })
  if (!ok) return
  isSigningOutOthers.value = true
  try {
    await auth.revokeOtherSessions()
    sessions.value = (sessions.value ?? []).filter((session) => session.current)
    toast.success('Other devices signed out', { description: 'This device stays signed in.' })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isSigningOutOthers.value = false
  }
}
</script>

<template>
  <Card class="gap-3">
    <CardHeader class="border-b border-border/60 pb-3">
      <CardTitle>Sessions</CardTitle>
      <CardDescription>
        Where you are signed in. If you don’t recognise a device, sign it out and change your password.
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-3">
      <div v-if="sessions === null" class="space-y-2">
        <Skeleton class="h-16 w-full rounded-xl" />
        <Skeleton class="h-16 w-full rounded-xl" />
      </div>
      <div v-else-if="loadError" class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 px-3.5 py-3">
        <p class="text-sm text-muted-foreground">{{ loadError }}</p>
        <Button size="sm" variant="outline" @click="load">Try again</Button>
      </div>
      <p v-else-if="!sessions.length" class="text-sm text-muted-foreground">No active sessions found.</p>
      <ul v-else class="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
        <li v-for="session in sessions" :key="session.id">
          <div class="flex items-start gap-3 px-3.5 py-3">
            <span class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <component :is="iconFor(session)" class="size-4" />
            </span>
            <button
              type="button"
              class="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              :aria-expanded="openId === session.id"
              :aria-controls="`session-${session.id}`"
              @click="toggle(session.id)"
            >
              <span class="flex flex-wrap items-center gap-2 text-sm font-medium">
                {{ session.device }}
                <span
                  v-if="session.current"
                  class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                >
                  This device
                </span>
              </span>
              <span class="mt-1 flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
                <MapPin class="mt-0.5 size-3.5 shrink-0" />
                <span class="min-w-0 break-words">{{ place(session) || 'Location unavailable' }}</span>
              </span>
              <span class="mt-0.5 block text-xs text-muted-foreground">
                <span class="font-mono">{{ session.publicIp ?? session.systemIp ?? 'IP unknown' }}</span>
                ·
                <template v-if="session.current">Active now</template>
                <template v-else>
                  Last active
                  <time :datetime="session.lastActiveAt" :title="formatDateTime(session.lastActiveAt)">{{ timeAgo(session.lastActiveAt) }}</time>
                </template>
                · signed in
                <time :datetime="session.createdAt" :title="formatDateTime(session.createdAt)">{{ timeAgo(session.createdAt) }}</time>
              </span>
            </button>
            <div class="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="ghost" :aria-label="`Details for ${session.device}`" @click="toggle(session.id)">
                Details <ChevronDown class="transition-transform" :class="openId === session.id && 'rotate-180'" />
              </Button>
              <Button v-if="!session.current" size="sm" variant="ghost" :loading="busyId === session.id" @click="signOut(session)">
                <LogOut /> Sign out
              </Button>
            </div>
          </div>

          <div
            v-if="openId === session.id"
            :id="`session-${session.id}`"
            class="border-t border-border/60 bg-muted/20 px-3.5 py-3"
          >
            <dl class="grid gap-x-6 gap-y-2.5 text-xs sm:grid-cols-2">
              <div v-for="row in sessionFacts(session)" :key="row.label" class="min-w-0">
                <dt class="text-muted-foreground">{{ row.label }}</dt>
                <dd class="mt-0.5 break-words font-medium" :class="row.mono && 'font-mono'">
                  {{ row.value }}
                  <a
                    v-if="row.label === 'Location' && mapLink(session)"
                    :href="mapLink(session)!"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="ml-2 inline-flex items-center gap-1 font-sans font-medium text-primary hover:underline"
                  >
                    Google Maps <ExternalLink class="size-3" />
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </li>
      </ul>

      <Button v-if="others.length" variant="outline" :loading="isSigningOutOthers" @click="signOutOthers">
        Sign out all other devices
      </Button>
    </CardContent>
  </Card>
</template>
