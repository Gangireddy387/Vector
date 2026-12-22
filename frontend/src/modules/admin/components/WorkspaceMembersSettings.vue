<script setup lang="ts">
import { useStorage } from '@vueuse/core'
import { Crown, Ellipsis, FolderKanban, LayoutGrid, List, MailPlus, MessageCircle, Search, ShieldCheck, UserCheck, UserMinus, UserPlus, UserRound, UserX } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SegmentedControl from '@/components/common/SegmentedControl.vue'
import Toolbar from '@/components/common/Toolbar.vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { toast } from 'vue-sonner'
import PresenceBadge from '@/components/common/PresenceBadge.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SelectField, type SelectFieldOption } from '@/components/forms'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/composables/useConfirm'
import { timeAgo } from '@/lib/format'
import { getErrorMessage, getFieldErrors } from '@/lib/http'
import { getPlanLimitKind } from '@/lib/plan-limit'
import { isNearLimit } from '@/lib/plan-usage'
import { shareInviteLink } from '@/lib/invite-link'
import { normalizePeopleLabel, peopleCountLabel } from '@/lib/people-label'
import { useAuthStore } from '@/modules/auth/auth.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import UsageMeters from '@/modules/plan/components/UsageMeters.vue'
import RequestUpgradeButton from './RequestUpgradeButton.vue'
import MeetButton from '@/modules/meetings/components/MeetButton.vue'
import { useDirectMessage } from '@/modules/messages/useDirectMessage'
import { usePresenceStore } from '@/stores/presence.store'
import type { OrganizationRole, WorkspaceMember, WorkspaceRole } from '@/types/models'
import { workspaceApi } from '../admin.api'
import { profileCoverStyle } from '../profile-cover'

const auth = useAuthStore()
const workspace = useWorkspaceStore()
const confirm = useConfirm()
const peopleLabel = computed(() => normalizePeopleLabel(workspace.settings.peopleLabel))
const { canMessage, messagePerson, openingId } = useDirectMessage()
const members = ref<WorkspaceMember[] | null>(null)
const customRoles = ref<OrganizationRole[]>([])
const planOverview = ref<Awaited<ReturnType<typeof workspaceApi.plan>> | null>(null)
const search = ref('')
const organizationName = computed(() => auth.organization?.name ?? 'this organization')
const canUseCustomRoles = computed(() => auth.hasFeature('customRoles'))
const showSeatUsage = computed(() => {
  const overview = planOverview.value
  if (!overview) return false
  return isNearLimit(overview.usage.members, overview.entitlements.limits.members)
})

const load = async () => {
  const [memberList, plan] = await Promise.all([
    workspaceApi.members(),
    workspaceApi.plan().catch(() => null),
  ])
  members.value = memberList
  planOverview.value = plan
  if (canUseCustomRoles.value) {
    try {
      customRoles.value = await workspaceApi.roles()
    } catch {
      customRoles.value = []
    }
  }
}
onMounted(load)

type PeopleFilter = 'all' | 'admin' | 'member' | 'invited' | 'disabled'
const filter = ref<PeopleFilter>('all')
const layout = useStorage<'cards' | 'list'>('vector.people.layout', 'cards')

const matchesFilter = (member: WorkspaceMember, value: PeopleFilter) =>
  value === 'all' || (value === 'admin' || value === 'member' ? member.workspaceRole === value : member.status === value)
const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  return (members.value ?? []).filter(
    (member) =>
      matchesFilter(member, filter.value) &&
      (!term || [member.name, member.email, member.title ?? ''].some((value) => value.toLowerCase().includes(term))),
  )
})
const adminCount = computed(() => (members.value ?? []).filter((member) => member.workspaceRole === 'admin').length)
const FILTERS = computed(() =>
  (
    [
      { value: 'all', label: 'Everyone' },
      { value: 'admin', label: 'Admins' },
      { value: 'member', label: 'Members' },
      { value: 'invited', label: 'Invited' },
      { value: 'disabled', label: 'Deactivated' },
    ] as const
  )
    .map((option) => ({ ...option, count: (members.value ?? []).filter((member) => matchesFilter(member, option.value)).length }))
    .filter((option) => option.value === 'all' || option.value === 'admin' || option.value === 'member' || option.count > 0),
)

const STATUS_BADGE = { active: 'success', invited: 'warning', disabled: 'outline' } as const
const STATUS_LABEL = { active: 'Active', invited: 'Invited', disabled: 'Deactivated' } as const
const presence = usePresenceStore()
/** Live status ("Available", "In a call", "Offline · last seen 2 hours ago"), or when they last used Vector. */
const activity = (member: WorkspaceMember) =>
  (member.status === 'active' && presence.describe(member.id)) || (member.lastSeenAt ? `Active ${timeAgo(member.lastSeenAt)}` : 'Not signed in yet')
const ROLE_OPTIONS: SelectFieldOption[] = [
  { value: 'admin', label: 'Admin', description: 'Organization settings and people' },
  { value: 'member', label: 'Member', description: 'Works in the projects they join' },
]

const customRoleOptions = computed<SelectFieldOption[]>(() => [
  { value: '', label: 'No custom role', description: 'Standard member' },
  ...customRoles.value.map((role) => ({
    value: role.id,
    label: role.name,
    description: role.description || role.permissions.join(', '),
  })),
])

async function run(task: () => Promise<unknown>, message: string) {
  try {
    await task()
    toast.success(message)
    await load()
  } catch (error) {
    toast.error(getErrorMessage(error))
  }
}

const changeRole = (member: WorkspaceMember, role: WorkspaceRole) =>
  run(
    () =>
      workspaceApi.updateMember(member.id, {
        workspaceRole: role,
        customRoleId: role === 'admin' ? null : member.customRoleId ?? null,
      }),
    `${member.name} is now ${role === 'admin' ? 'an admin' : 'a member'}`,
  )

const changeCustomRole = (member: WorkspaceMember, customRoleId: string) =>
  run(
    () =>
      workspaceApi.updateMember(member.id, {
        workspaceRole: 'member',
        customRoleId: customRoleId || null,
      }),
    customRoleId
      ? `${member.name} assigned “${customRoles.value.find((role) => role.id === customRoleId)?.name ?? 'custom role'}”`
      : `${member.name} is a standard member`,
  )

async function toggleStatus(member: WorkspaceMember) {
  const disabling = member.status === 'active'
  if (disabling) {
    const confirmed = await confirm({
      title: `Deactivate ${member.name}?`,
      description: `They lose access to ${organizationName.value} until reactivated. Their work stays intact, and their other organizations are not affected.`,
      confirmLabel: 'Deactivate',
      destructive: true,
    })
    if (!confirmed) return
  }
  await run(
    () => workspaceApi.updateMember(member.id, { status: disabling ? 'disabled' : 'active' }),
    disabling ? `${member.name} deactivated` : `${member.name} reactivated`,
  )
}

async function remove(member: WorkspaceMember) {
  const confirmed = await confirm({
    title: `Remove ${member.name} from ${organizationName.value}?`,
    description: 'They are taken out of every project here and their open work becomes unassigned. You can invite them again later.',
    confirmLabel: 'Remove',
    destructive: true,
  })
  if (confirmed) await run(() => workspaceApi.removeMember(member.id), `${member.name} removed`)
}

/** A new invitation email (or link to share) for someone who has not accepted yet; earlier links stop working. */
const resendingId = ref<string | null>(null)
async function resend(member: WorkspaceMember) {
  resendingId.value = member.id
  try {
    const result = await workspaceApi.resendInvitation(member.id)
    if (result.inviteLink) {
      const slug = auth.organization?.slug
      await shareInviteLink(member.email, result.inviteLink, {
        previewUrl: slug ? `${window.location.origin}/workday?org=${encodeURIComponent(slug)}` : `${window.location.origin}/workday`,
      })
    }
    else toast.success(`New invitation sent to ${member.email}`, { description: 'Earlier invitation links no longer work; they should use the newest email.' })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    resendingId.value = null
  }
}

// --- Invite -----------------------------------------------------------------
const invite = ref({ emails: '', role: 'member' as WorkspaceRole, customRoleId: '' })
const inviteError = ref('')
const isInviting = ref(false)
const seatLimitHit = ref(false)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseInviteEmails(raw: string) {
  const seen = new Set<string>()
  const emails: string[] = []
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase()
    if (!email || seen.has(email)) continue
    seen.add(email)
    emails.push(email)
  }
  return emails
}
const inviteEmails = computed(() => parseInviteEmails(invite.value.emails))

async function sendInvite() {
  inviteError.value = ''
  seatLimitHit.value = false
  const emails = inviteEmails.value
  if (!emails.length) {
    inviteError.value = 'Enter at least one email address'
    return
  }
  const invalid = emails.find((email) => !EMAIL_PATTERN.test(email))
  if (invalid) {
    inviteError.value = `“${invalid}” does not look like an email address`
    return
  }
  isInviting.value = true
  const progress = emails.length > 1 ? toast.loading(`Inviting 0 of ${emails.length}…`) : null
  let sent = 0
  const failures: string[] = []
  try {
    for (const email of emails) {
      try {
        const member = await workspaceApi.invite({
          email,
          role: invite.value.role,
          customRoleId: invite.value.role === 'member' && invite.value.customRoleId ? invite.value.customRoleId : null,
        })
        sent += 1
        if (progress) toast.loading(`Inviting ${sent} of ${emails.length}…`, { id: progress })
        if (emails.length === 1) {
          if (member.inviteLink) {
            const slug = auth.organization?.slug
            await shareInviteLink(member.email, member.inviteLink, {
              previewUrl: slug ? `${window.location.origin}/workday?org=${encodeURIComponent(slug)}` : `${window.location.origin}/workday`,
            })
          } else {
            toast.success(member.invited ? `Invitation sent to ${member.email}` : `${member.name} added to ${organizationName.value}`, {
              description: member.invited
                ? 'They land on Home to Start my day after accepting.'
                : 'They already had a Vector account and can switch to this organization now.',
            })
          }
        }
      } catch (error) {
        seatLimitHit.value = seatLimitHit.value || Boolean(getPlanLimitKind(error))
        failures.push(`${email}: ${getFieldErrors(error).email ?? getErrorMessage(error)}`)
        if (getPlanLimitKind(error)) break
      }
    }
    if (emails.length > 1) {
      if (progress) toast.dismiss(progress)
      if (sent) toast.success(`Invited ${sent} of ${emails.length}`, { description: failures.length ? failures.slice(0, 3).join(' · ') : undefined })
      else if (failures.length) inviteError.value = failures[0]!
    } else if (failures.length) {
      inviteError.value = failures[0]!.replace(/^[^:]+:\s*/, '')
    }
    if (sent) {
      invite.value = { emails: '', role: 'member', customRoleId: '' }
      await load()
    }
  } finally {
    if (progress) toast.dismiss(progress)
    isInviting.value = false
  }
}
</script>

<template>
  <div class="space-y-3.5 sm:space-y-4">
    <Card>
      <CardHeader>
        <CardTitle>Invite {{ peopleLabel.toLowerCase() }}</CardTitle>
        <CardDescription>
          They join {{ organizationName }} and land on Start my day.
          <template v-if="auth.hasFeature('emailInvitations')"> New {{ peopleLabel.toLowerCase() }} get an email to set up their account.</template>
          <template v-else>
            Invitation emails are off on this plan — you’ll get a link to share after inviting.
          </template>
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <UsageMeters
          v-if="showSeatUsage && planOverview && !seatLimitHit"
          :usage="planOverview.usage"
          :limits="planOverview.entitlements.limits"
          :pending="planOverview.upgradeRequest"
          focus-request="seats"
          :member-count="planOverview.usage.members"
          :only="['seats']"
          seat-near-hint="Buy more seats or ask the portal admin."
          compact
          @update="load"
        />
        <div
          v-if="seatLimitHit"
          class="flex flex-col gap-2 rounded-lg border border-dashed border-amber-500/30 bg-amber-500/10 px-3 py-2.5 sm:flex-row sm:items-center"
        >
          <p class="min-w-0 flex-1 text-xs text-amber-900 dark:text-amber-200">People limit reached. Buy more seats or ask the portal admin.</p>
          <RequestUpgradeButton target="seats" size="sm" variant="outline" :member-count="members?.length || 1" />
        </div>
        <form class="space-y-3" @submit.prevent="sendInvite">
          <div class="space-y-1">
            <Textarea
              v-model="invite.emails"
              rows="3"
              class="min-h-[5.5rem] w-full"
              placeholder="colleague@company.com&#10;or paste several, separated by commas or new lines"
              aria-label="Email addresses"
              autocomplete="off"
              required
            />
            <p class="text-xs text-muted-foreground">
              {{ inviteEmails.length ? `${inviteEmails.length} email${inviteEmails.length === 1 ? '' : 's'}` : 'One or more emails' }}
            </p>
            <p v-if="inviteError" class="text-xs text-destructive" role="alert">{{ inviteError }}</p>
          </div>
          <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <SelectField v-model="invite.role" :options="ROLE_OPTIONS" class="w-full sm:w-40" content-class="w-72" align="start" aria-label="Role" />
            <SelectField
              v-if="canUseCustomRoles && invite.role === 'member' && customRoles.length"
              v-model="invite.customRoleId"
              :options="customRoleOptions"
              class="w-full sm:w-44"
              content-class="w-80"
              align="start"
              aria-label="Custom role"
            />
            <Button type="submit" class="w-full sm:ml-auto sm:w-auto" :loading="isInviting" :disabled="!inviteEmails.length">
              <UserPlus /> {{ inviteEmails.length > 1 ? `Invite ${inviteEmails.length}` : 'Invite' }}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>{{ peopleLabel }}</CardTitle>
        <CardDescription>
          {{ members?.length ?? 0 }} {{ peopleCountLabel(peopleLabel, members?.length ?? 0).toLowerCase() }} in {{ organizationName }} · {{ adminCount }} admin{{ adminCount === 1 ? '' : 's' }}. Admins manage the organization's
          settings and {{ peopleLabel.toLowerCase() }}.
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="space-y-3">
          <div class="relative w-full min-w-0 sm:max-w-xs">
            <Search class="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="search" placeholder="Search by name, title or email" class="pl-9" :aria-label="`Search ${peopleLabel.toLowerCase()}`" />
          </div>
          <Toolbar variant="wrap" dense justify="between" class="w-full">
            <template #start>
              <div class="flex flex-wrap gap-1.5" role="group" :aria-label="`Filter ${peopleLabel.toLowerCase()}`">
                <Button
                  v-for="option in FILTERS"
                  :key="option.value"
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-7 rounded-full px-2.5"
                  :class="
                    filter === option.value
                      ? 'border-primary/50 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
                      : 'text-muted-foreground'
                  "
                  :aria-pressed="filter === option.value"
                  @click="filter = option.value"
                >
                  {{ option.label }}
                  <span class="tabular-nums opacity-70">{{ option.count }}</span>
                </Button>
              </div>
            </template>
            <template #end>
              <SegmentedControl
                v-model="layout"
                class="h-7 shrink-0 self-center"
                size="sm"
                aria-label="Layout"
                :options="[
                  { value: 'cards', label: 'Cards', icon: LayoutGrid },
                  { value: 'list', label: 'List', icon: List },
                ]"
              />
            </template>
          </Toolbar>
        </div>

        <div v-if="!members" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton v-for="index in 6" :key="index" class="h-64 w-full rounded-xl" />
        </div>

        <EmptyState v-else-if="!filtered.length" :icon="Search" title="Nobody matches" description="Try another name or filter." class="border border-dashed py-12" />

        <div v-else-if="layout === 'cards'" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <article
            v-for="member in filtered"
            :key="member.id"
            class="group relative flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
            :class="member.status === 'disabled' && 'opacity-70'"
          >
            <div class="h-16" :style="profileCoverStyle(member.avatarColor)" />

            <DropdownMenu v-if="member.id !== auth.user?.id">
              <DropdownMenuTrigger as-child>
                <button
                  type="button"
                  class="absolute top-2.5 right-2.5 flex size-7 items-center justify-center rounded-lg bg-black/25 text-white backdrop-blur-sm transition-colors hover:bg-black/40"
                  :aria-label="`Actions for ${member.name}`"
                >
                  <Ellipsis class="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="w-52">
                <DropdownMenuItem @select="$router.push({ name: 'member-profile', params: { userId: member.id } })"><UserRound /> View profile</DropdownMenuItem>
                <DropdownMenuItem @select="changeRole(member, member.workspaceRole === 'admin' ? 'member' : 'admin')">
                  <ShieldCheck /> {{ member.workspaceRole === 'admin' ? 'Make member' : 'Make admin' }}
                </DropdownMenuItem>
                <DropdownMenuItem v-if="member.status !== 'invited'" @select="toggleStatus(member)">
                  <component :is="member.status === 'active' ? UserX : UserCheck" /> {{ member.status === 'active' ? 'Deactivate' : 'Reactivate' }}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" @select="remove(member)"><UserMinus /> Remove from organization</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <RouterLink
              :to="{ name: 'member-profile', params: { userId: member.id } }"
              class="-mt-9 flex flex-1 flex-col items-center px-4 pt-0 pb-4 text-center"
              :title="`View ${member.name}'s profile`"
            >
              <span class="relative shrink-0">
                <UserAvatar :user="member" size="xl" class="ring-[3px] ring-card shadow-md" />
                <PresenceBadge
                  v-if="member.status === 'active' && presence.statusOf(member.id)"
                  :status="presence.statusOf(member.id)!"
                  size="lg"
                  class="absolute right-0.5 bottom-0.5"
                />
              </span>

              <div class="mt-3 flex w-full min-w-0 flex-col items-center gap-1">
                <span class="line-clamp-2 w-full text-[15px] leading-snug font-semibold tracking-tight transition-colors group-hover:text-primary">
                  {{ member.name }}
                </span>
                <Badge v-if="member.id === auth.user?.id" variant="soft" class="h-5 px-1.5 text-[10px] leading-none">You</Badge>
                <span class="line-clamp-1 w-full text-sm text-muted-foreground">{{ member.title || 'No job title yet' }}</span>
              </div>

              <div class="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                <Badge :variant="member.workspaceRole === 'admin' ? 'default' : 'secondary'">
                  <Crown v-if="member.workspaceRole === 'admin'" />
                  {{
                    member.workspaceRole === 'admin'
                      ? 'Admin'
                      : member.customRole?.name
                        ? member.customRole.name
                        : 'Member'
                  }}
                </Badge>
                <Badge :variant="STATUS_BADGE[member.status]">{{ STATUS_LABEL[member.status] }}</Badge>
              </div>

              <div class="mt-3 flex w-full items-center justify-center gap-2 text-xs text-muted-foreground">
                <span class="inline-flex items-center gap-1 tabular-nums">
                  <FolderKanban class="size-3.5 shrink-0" />
                  {{ member.projectCount }} project{{ member.projectCount === 1 ? '' : 's' }}
                </span>
                <span class="size-0.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                <span class="truncate">{{ activity(member) }}</span>
              </div>
            </RouterLink>

            <div class="mt-auto flex items-center gap-1.5 border-t border-border/70 bg-muted/20 px-2.5 py-2">
              <Button variant="outline" size="sm" class="min-w-0 flex-1" as-child>
                <RouterLink :to="{ name: 'member-profile', params: { userId: member.id } }"><UserRound /> Profile</RouterLink>
              </Button>
              <Button
                v-if="canMessage(member.id) && member.status === 'active'"
                variant="outline"
                size="icon-sm"
                :title="`Message ${member.name}`"
                :aria-label="`Message ${member.name}`"
                :loading="openingId === member.id"
                @click="messagePerson(member.id)"
              >
                <MessageCircle />
              </Button>
              <MeetButton v-if="member.status === 'active'" compact :preset="{ title: `Call with ${member.name}`, people: [member] }" />
              <Button
                v-if="member.status === 'invited'"
                variant="outline"
                size="icon-sm"
                :title="`Send ${member.email} a new invitation`"
                :aria-label="`Resend invitation to ${member.email}`"
                :loading="resendingId === member.id"
                @click="resend(member)"
              >
                <MailPlus />
              </Button>
            </div>
          </article>
        </div>

        <ul v-else class="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/80 bg-card shadow-soft">
          <li
            v-for="member in filtered"
            :key="member.id"
            class="flex flex-col gap-3 p-3.5 transition-colors hover:bg-accent/25 sm:flex-row sm:items-center sm:gap-4"
            :class="member.status === 'disabled' && 'opacity-70'"
          >
            <RouterLink
              :to="{ name: 'member-profile', params: { userId: member.id } }"
              class="group flex min-w-0 flex-1 items-start gap-3"
              :title="`View ${member.name}'s profile`"
            >
              <UserAvatar :user="member" size="md" class="mt-0.5 shrink-0" :presence="member.status === 'active'" />
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span class="truncate text-[15px] leading-snug font-semibold tracking-tight transition-colors group-hover:text-primary">
                    {{ member.name }}
                  </span>
                  <Badge v-if="member.id === auth.user?.id" variant="soft" class="h-5 shrink-0 px-1.5 text-[10px] leading-none">You</Badge>
                </div>
                <p class="truncate text-sm text-muted-foreground">
                  {{ member.title || 'No job title yet' }}
                  <span class="text-muted-foreground/50"> · </span>
                  {{ member.email }}
                </p>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge :variant="member.workspaceRole === 'admin' ? 'default' : 'secondary'">
                    <Crown v-if="member.workspaceRole === 'admin'" />
                    {{
                      member.workspaceRole === 'admin'
                        ? 'Admin'
                        : member.customRole?.name
                          ? member.customRole.name
                          : 'Member'
                    }}
                  </Badge>
                  <Badge :variant="STATUS_BADGE[member.status]">{{ STATUS_LABEL[member.status] }}</Badge>
                  <span class="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                    <FolderKanban class="size-3.5 shrink-0" />
                    {{ member.projectCount }} project{{ member.projectCount === 1 ? '' : 's' }}
                  </span>
                  <span class="size-0.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                  <span class="truncate text-xs text-muted-foreground">{{ activity(member) }}</span>
                </div>
              </div>
            </RouterLink>

            <div class="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
              <SelectField
                :model-value="member.workspaceRole"
                :options="ROLE_OPTIONS"
                :disabled="member.id === auth.user?.id"
                size="sm"
                class="w-full sm:w-36"
                content-class="w-[min(18rem,calc(100vw-1.5rem))]"
                align="end"
                :aria-label="`Organization role of ${member.name}`"
                @update:model-value="(value) => value && value !== member.workspaceRole && changeRole(member, value as WorkspaceRole)"
              />
              <SelectField
                v-if="canUseCustomRoles && member.workspaceRole === 'member' && customRoles.length"
                :model-value="member.customRoleId ?? ''"
                :options="customRoleOptions"
                :disabled="member.id === auth.user?.id"
                size="sm"
                class="w-full sm:w-44"
                content-class="w-[min(20rem,calc(100vw-1.5rem))]"
                align="end"
                :aria-label="`Custom role of ${member.name}`"
                @update:model-value="(value) => value !== (member.customRoleId ?? '') && changeCustomRole(member, String(value ?? ''))"
              />
              <Button
                v-if="member.status !== 'invited'"
                variant="ghost"
                size="sm"
                :class="member.status === 'active' && 'text-destructive hover:text-destructive'"
                :disabled="member.id === auth.user?.id"
                @click="toggleStatus(member)"
              >
                {{ member.status === 'active' ? 'Deactivate' : 'Reactivate' }}
              </Button>
              <Button
                v-else
                variant="ghost"
                size="sm"
                :loading="resendingId === member.id"
                :title="`Send ${member.email} a new invitation`"
                @click="resend(member)"
              >
                <MailPlus /> Resend
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                class="text-muted-foreground hover:text-destructive"
                :disabled="member.id === auth.user?.id"
                :aria-label="`Remove ${member.name} from the organization`"
                @click="remove(member)"
              >
                <UserMinus />
              </Button>
            </div>
          </li>
        </ul>
      </CardContent>
    </Card>
  </div>
</template>
