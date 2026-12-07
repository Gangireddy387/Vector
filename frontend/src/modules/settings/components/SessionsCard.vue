<script setup lang="ts">
import { ChevronDown, LogOut, Monitor, Smartphone, Tablet } from 'lucide-vue-next'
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
const busyId = ref<string | null>(null)
const openId = ref<string | null>(null)
const isSigningOutOthers = ref(false)

const others = computed(() => (sessions.value ?? []).filter((session) => !session.current))

const METHOD_LABEL: Record<string, string> = { password: 'Password', google: 'Google', microsoft: 'Microsoft', oidc: 'Single sign-on' }
const SYSTEM_IP_HINT = {
  loopback: 'this computer',
  private: 'local network',
  public: 'internet',
} as const

const iconFor = (session: SessionInfo) =>
  session.deviceType === 'mobile' ? Smartphone : session.deviceType === 'tablet' ? Tablet : Monitor

/** 🇮🇳 from "IN" — regional-indicator letters; shows nothing where the system has no flag fonts. */
const flag = (code?: string | null) =>
  code && /^[A-Za-z]{2}$/.test(code) ? String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 127397 + letter.charCodeAt(0))) : ''

const nameAndVersion = (item: { name: string; version: string | null } | null) =>
  item ? [item.name, item.version].filter(Boolean).join(' ') : null

const hasLocation = (session: SessionInfo) => Boolean(session.location?.label)

function details(session: SessionInfo) {
  const location = session.location
  return [
    { label: 'Approximate location', value: location?.label ? `${flag(location.countryCode)} ${location.label}`.trim() : null },
    { label: 'Public IP', value: session.publicIp, mono: true },
    {
      label: 'System IP',
      value: session.systemIp,
      hint: session.viaLoopback ? 'this computer, local network' : session.systemIpKind ? SYSTEM_IP_HINT[session.systemIpKind] : null,
      mono: true,
    },
    ...(session.connectedVia ? [{ label: 'Connected via', value: session.connectedVia, hint: 'localhost', mono: true }] : []),
    { label: 'Network provider', value: location?.isp },
    { label: 'Time zone', value: location?.timezone },
    { label: 'Browser', value: nameAndVersion(session.browser ? { name: session.browser.name, version: session.browser.version } : null) },
    { label: 'Operating system', value: nameAndVersion(session.os) },
    { label: 'Device type', value: session.deviceType === 'unknown' ? null : session.deviceType[0].toUpperCase() + session.deviceType.slice(1) },
    { label: 'Signed in with', value: session.method ? (METHOD_LABEL[session.method] ?? session.method) : null },
    { label: 'Signed in', value: formatDateTime(session.createdAt) },
    { label: 'Last active', value: session.current ? 'Now' : formatDateTime(session.lastActiveAt) },
  ]
}

async function load() {
  try {
    sessions.value = await auth.listSessions()
  } catch (error) {
    sessions.value = []
    toast.error(getErrorMessage(error))
  }
}

onMounted(() => void load())

const toggle = (id: string) => (openId.value = openId.value === id ? null : id)

/** What a person can recognise a device by when asked to confirm. */
const describe = (session: SessionInfo) =>
  [session.device, session.location?.label, session.publicIp ?? session.systemIp].filter(Boolean).join(' · ')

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
        <Skeleton class="h-14 w-full rounded-xl" />
        <Skeleton class="h-14 w-full rounded-xl" />
      </div>
      <p v-else-if="!sessions.length" class="text-sm text-muted-foreground">No active sessions found.</p>
      <ul v-else class="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70">
        <li v-for="session in sessions" :key="session.id">
          <div class="flex flex-wrap items-center gap-3 px-3.5 py-3">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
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
              <span class="mt-0.5 block text-xs text-muted-foreground">
                <template v-if="hasLocation(session)">
                  {{ flag(session.location?.countryCode) }} {{ session.location?.label }}
                </template>
                <template v-else>Location unavailable</template>
                · <span class="font-mono">{{ session.publicIp ?? session.systemIp ?? 'IP unknown' }}</span>
              </span>
              <span class="mt-0.5 block text-xs text-muted-foreground">
                <template v-if="session.current">Active now</template>
                <template v-else>
                  Last active
                  <time :datetime="session.lastActiveAt" :title="formatDateTime(session.lastActiveAt)">{{ timeAgo(session.lastActiveAt) }}</time>
                </template>
                · signed in
                <time :datetime="session.createdAt" :title="formatDateTime(session.createdAt)">{{ timeAgo(session.createdAt) }}</time>
              </span>
            </button>
            <Button size="sm" variant="ghost" :aria-label="`Details for ${session.device}`" @click="toggle(session.id)">
              Details <ChevronDown class="transition-transform" :class="openId === session.id && 'rotate-180'" />
            </Button>
            <Button v-if="!session.current" size="sm" variant="ghost" :loading="busyId === session.id" @click="signOut(session)">
              <LogOut /> Sign out
            </Button>
          </div>

          <dl
            v-if="openId === session.id"
            :id="`session-${session.id}`"
            class="grid gap-x-6 gap-y-2.5 border-t border-border/60 bg-muted/20 px-3.5 py-3 text-xs sm:grid-cols-2"
          >
            <template v-for="row in details(session)" :key="row.label">
              <div class="min-w-0">
                <dt class="text-muted-foreground">{{ row.label }}</dt>
                <dd class="mt-0.5 break-words font-medium" :class="row.mono && 'font-mono'">
                  <template v-if="row.value">
                    {{ row.value }}
                    <span v-if="row.hint" class="font-sans font-normal text-muted-foreground">({{ row.hint }})</span>
                  </template>
                  <span v-else class="font-sans font-normal text-muted-foreground">Not available</span>
                </dd>
              </div>
            </template>
            <div v-if="session.userAgent" class="min-w-0 sm:col-span-2">
              <dt class="text-muted-foreground">Browser string</dt>
              <dd class="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">{{ session.userAgent }}</dd>
            </div>
          </dl>
        </li>
      </ul>

      <p class="text-xs text-muted-foreground">
        Location is approximate. It comes from the public IP address, so it shows where the network is, not the exact device.
        On a local network or this computer the public IP is the address your internet connection uses.
      </p>

      <Button v-if="others.length" variant="outline" :loading="isSigningOutOthers" @click="signOutOthers">
        Sign out all other devices
      </Button>
    </CardContent>
  </Card>
</template>
