<script setup lang="ts">
import { useOnline, useStorage } from '@vueuse/core'
import { format, isThisWeek, isToday, isYesterday, parseISO } from 'date-fns'
import {
  ArrowLeft,
  ArrowUpRight,
  BellOff,
  CheckCheck,
  EllipsisVertical,
  Eraser,
  Inbox,
  LayoutList,
  MessageCircle,
  PanelLeft,
  PanelLeftClose,
  Search,
  Trash2,
} from 'lucide-vue-next'
import { computed, defineAsyncComponent, onMounted, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import PageFrame from '@/components/common/PageFrame.vue'
import SplitPane from '@/components/common/SplitPane.vue'
import Toolbar from '@/components/common/Toolbar.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDevice } from '@/composables/useDevice'
import { formatDate, timeAgo } from '@/lib/format'
import { toPlainText } from '@/lib/markdown'
import { useAuthStore } from '@/modules/auth/auth.store'
import IssueDetailView from '@/modules/issues/components/detail/IssueDetailView.vue'
import SupportChatThread from '@/modules/support/components/SupportChatThread.vue'
import { organizationSupportApi } from '@/modules/support/support.api'
import type { AppNotification } from '@/types/models'
import NotificationDetail from '../components/NotificationDetail.vue'
import { INBOX_FILTERS, type InboxFilter, kindOf, matchesFilter } from '../notification-kinds'
import { useNotificationsStore } from '../notifications.store'

const ProjectChatPage = defineAsyncComponent(() => import('@/modules/chat/pages/ProjectChatPage.vue'))

const notifications = useNotificationsStore()
const auth = useAuthStore()
const router = useRouter()
const { isDesktop, isWide, isTable } = useDevice()
const isOnline = useOnline()
const filter = ref<InboxFilter>('all')
const supportChat = useTemplateRef<InstanceType<typeof SupportChatThread>>('supportChat')
const search = ref('')
const selectedKey = ref<string | null>(null)
/** Persist pane visibility so Reminders / Inbox reading can reclaim width. */
const folderOpen = useStorage('vector.inbox.folderOpen', true)
const listOpen = useStorage('vector.inbox.listOpen', true)

onMounted(() => void notifications.fetchNotifications().catch(() => undefined))

async function retryLoad() {
  try {
    await notifications.fetchNotifications()
  } catch {
    /* loadError is set on the store */
  }
}

const unreadIn = (value: InboxFilter) => notifications.items.filter((notification) => !notification.readAt && matchesFilter(notification, value)).length
const totalIn = (value: InboxFilter) => notifications.items.filter((notification) => matchesFilter(notification, value)).length
const folders = computed(() => INBOX_FILTERS)
const activeFolder = computed(() => folders.value.find((folder) => folder.value === filter.value) ?? folders.value[0]!)
function chooseFilter(value: InboxFilter) {
  filter.value = value
  selectedKey.value = null
}

const visible = computed(() => {
  const term = search.value.trim().toLowerCase()
  return notifications.items.filter(
    (notification) =>
      matchesFilter(notification, filter.value) &&
      (!term || `${notification.title} ${toPlainText(notification.body ?? '', 400)}`.toLowerCase().includes(term)),
  )
})

interface Entry {
  key: string
  latest: AppNotification
  items: AppNotification[]
}

const dayOf = (notification: AppNotification) => {
  const date = parseISO(notification.createdAt)
  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'
  if (isThisWeek(date, { weekStartsOn: 1 })) return 'This week'
  return 'Earlier'
}

/**
 * Day sections. Messages from the Vector team are one conversation per organization, so they always fold into a
 * single entry at the newest message; other notifications in a row about the same thing (same type and link) fold too.
 */
const sections = computed(() => {
  const result: Array<{ label: string; entries: Entry[] }> = []
  let supportEntry: Entry | null = null
  for (const notification of visible.value) {
    if (notification.type === 'support_message' && supportEntry) {
      supportEntry.items.push(notification)
      continue
    }
    const label = dayOf(notification)
    let section = result.at(-1)
    if (!section || section.label !== label) result.push((section = { label, entries: [] }))
    const previous = section.entries.at(-1)
    const sameThread = previous && notification.link && previous.latest.type === notification.type && previous.latest.link === notification.link
    if (sameThread) previous.items.push(notification)
    else {
      const entry = { key: notification.id, latest: notification, items: [notification] }
      section.entries.push(entry)
      if (notification.type === 'support_message') supportEntry = entry
    }
  }
  return result
})
const entries = computed(() => sections.value.flatMap((section) => section.entries))
const selected = computed(() => entries.value.find((entry) => entry.key === selectedKey.value) ?? null)

/** Task links look like /issues/KEY-12; those open the full task in the pane. */
const taskKeyOf = (notification: AppNotification) => notification.link?.match(/^\/issues\/([A-Z][A-Z0-9]*-\d+)/i)?.[1]?.toUpperCase() ?? null
const taskKey = computed(() => (selected.value ? taskKeyOf(selected.value.latest) : null))
/** Project chat links (/projects/:id/chat?message=…) open that conversation at the message, ready to reply. */
const chatTarget = computed(() => {
  const link = selected.value?.latest.link
  const projectId = link?.match(/^\/projects\/([^/?#]+)\/chat(?:[?#]|$)/)?.[1]
  if (!projectId || !auth.hasFeature('chat')) return null
  return { projectId, messageId: new URLSearchParams(link!.split('?')[1] ?? '').get('message') }
})
/** What the reading pane shows: the live support chat, the task itself, the project chat, or the notification with its context. */
const paneMode = computed(() => {
  if (!selected.value) return null
  if (selected.value.latest.type === 'support_message' && auth.isOrganizationAdmin && auth.organization) return 'chat'
  if (taskKey.value) return 'task'
  return chatTarget.value ? 'project-chat' : 'thread'
})

const projectOf = (notification: AppNotification) => notification.link?.match(/^\/projects\/([^/?#]+)/)?.[1] ?? null
/** Other notifications about the selected one's project, for the "More from…" list. */
const related = computed(() => {
  if (!selected.value) return []
  const projectId = projectOf(selected.value.latest)
  if (!projectId) return []
  const own = new Set(selected.value.items.map((item) => item.id))
  return notifications.items.filter((item) => !own.has(item.id) && projectOf(item) === projectId).slice(0, 6)
})
function selectNotification(id: string) {
  let entry = entries.value.find((item) => item.items.some((notification) => notification.id === id))
  if (!entry) {
    filter.value = 'all'
    search.value = ''
    entry = entries.value.find((item) => item.items.some((notification) => notification.id === id))
  }
  if (entry) select(entry)
}

const isUnread = (entry: Entry) => entry.items.some((item) => !item.readAt)
const markEntryRead = (entry: Entry, clicked = false) =>
  Promise.all(
    entry.items
      .filter((item) => !item.readAt || (clicked && !item.clickedAt))
      .map((item) => (clicked ? notifications.openNotification(item) : notifications.markRead(item))),
  )
async function removeEntry(entry: Entry) {
  if (selectedKey.value === entry.key) selectedKey.value = null
  await Promise.all(entry.items.map((item) => notifications.remove(item)))
}

/** Workspace shell: show it in the reading pane. Phones: go straight to the linked place. */
function select(entry: Entry) {
  const navigates = !isDesktop.value && Boolean(entry.latest.link)
  void markEntryRead(entry, navigates)
  if (isDesktop.value) selectedKey.value = entry.key
  else if (entry.latest.link) void router.push(entry.latest.link)
}
function openLink(entry: Entry) {
  void markEntryRead(entry, true)
  if (entry.latest.link) void router.push(entry.latest.link)
}

const senderOf = (notification: AppNotification) => notification.actor?.name ?? kindOf(notification.type).label
const listTime = (notification: AppNotification) => {
  const date = parseISO(notification.createdAt)
  return isToday(date) ? format(date, 'HH:mm') : format(date, 'd MMM')
}

/**
 * Folder rail: when browsing on desktop/tablet, or while reading from xl —
 * unless the user hid it. At ~1024 the rail still auto-hides while reading.
 */
const showFolderRail = computed(
  () => folderOpen.value && isDesktop.value && (!selected.value || isTable.value),
)
/** Reading pane only on desktop/tablet shells — phones navigate out. */
const reading = computed(() => (isDesktop.value ? selected.value : null))
/** Hide notification list while reading so the detail pane goes full width (Wiki-style). */
const listCollapsed = computed(() => isWide.value && Boolean(reading.value) && !listOpen.value)
const foldersHiddenWhileReading = computed(() => Boolean(reading.value) && isTable.value && !folderOpen.value)
const showPaneRestores = computed(() => listCollapsed.value || foldersHiddenWhileReading.value)

const EMPTY: Record<InboxFilter, { title: string; description: string }> = {
  all: { title: 'Nothing here yet', description: 'You will hear about tasks assigned to you, mentions, deadlines and work you watch.' },
  unread: { title: 'You are all caught up', description: 'New notifications show up here until you open them.' },
  assigned: { title: 'Nothing assigned', description: 'Tasks someone gives you appear here.' },
  mentions: { title: 'No mentions', description: 'When someone @mentions you in a comment or chat, it shows up here.' },
  updates: { title: 'No updates', description: 'Status changes, comments and sprint news on work you watch.' },
  reminders: { title: 'No reminders', description: 'Due dates and blockers that need your attention.' },
  support: { title: 'No messages from the Vector team', description: 'Messages from the portal team appear here and in Organization settings.' },
}
</script>

<template>
  <!-- One adaptive shell: phone, tablet and desktop share the same filters + notifications language -->
  <PageFrame mode="bare" gap="none" pad="none" class="flex h-full min-h-0 flex-1 flex-col bg-background">
    <Toolbar
      variant="wrap"
      dense
      class="shrink-0 border-b border-border px-3"
      :class="isDesktop ? 'h-12 sm:gap-3 sm:px-4' : 'h-11 gap-2'"
    >
      <h1 v-if="isDesktop" class="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
        Inbox
        <span
          v-if="notifications.unreadCount"
          class="rounded-full bg-primary/12 px-1.5 text-[11px] font-semibold text-primary tabular-nums dark:bg-primary/20"
        >
          {{ notifications.unreadCount }}
        </span>
      </h1>
      <div class="relative min-w-0 flex-1" :class="isDesktop ? 'ml-auto w-36 sm:w-44 lg:w-60 sm:flex-none' : ''">
        <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="search" class="h-8 pl-8 sm:h-7" placeholder="Search notifications" aria-label="Search notifications" />
      </div>
      <Button
        variant="outline"
        size="sm"
        class="shrink-0"
        :disabled="!notifications.unreadCount"
        @click="notifications.markAllRead()"
      >
        <CheckCheck />
        <span class="hidden sm:inline">Mark all read</span>
      </Button>
    </Toolbar>

    <div class="flex min-h-0 flex-1 overflow-hidden">
      <!-- Desktop/tablet: vertical filters -->
      <nav
        v-if="showFolderRail"
        class="flex w-40 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-muted/20 px-2 py-3 scrollbar-thin xl:w-[12.5rem]"
        aria-label="Inbox filters"
      >
        <div class="mb-1.5 flex items-center gap-1 px-1">
          <p class="min-w-0 flex-1 px-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Filters</p>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            class="size-7 shrink-0 text-muted-foreground"
            title="Hide filters"
            aria-label="Hide filters"
            @click="folderOpen = false"
          >
            <PanelLeftClose class="size-3.5" />
          </Button>
        </div>
        <button
          v-for="folder in folders"
          :key="folder.value"
          type="button"
          class="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-medium transition-colors"
          :class="
            filter === folder.value
              ? 'bg-card text-foreground shadow-soft ring-1 ring-border/80'
              : 'text-muted-foreground hover:bg-card/70 hover:text-foreground'
          "
          :aria-current="filter === folder.value ? 'page' : undefined"
          @click="chooseFilter(folder.value)"
        >
          <component :is="folder.icon" class="size-4 shrink-0" :class="filter === folder.value && 'text-primary'" />
          <span class="min-w-0 flex-1 truncate">{{ folder.label }}</span>
          <span
            v-if="unreadIn(folder.value)"
            class="min-w-5 rounded-full bg-primary px-1.5 text-center text-[10px] font-semibold text-primary-foreground tabular-nums"
            :aria-label="`${unreadIn(folder.value)} unread`"
          >
            {{ unreadIn(folder.value) }}
          </span>
          <span v-else-if="totalIn(folder.value)" class="text-[11px] font-medium text-muted-foreground/80 tabular-nums">
            {{ totalIn(folder.value) }}
          </span>
        </button>
      </nav>

      <SplitPane
        require-selection
        :selected="Boolean(reading)"
        :collapsed="listCollapsed"
        master-class="w-[min(20rem,36%)] shrink-0 xl:w-[min(24rem,34%)] 2xl:w-[26rem]"
        class="min-h-0 flex-1"
      >
        <template #master>
          <!-- Phone: same filters as chips so the model matches desktop (scroll row, not wrap) -->
          <div
            v-if="!isDesktop"
            class="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border/70 px-3 py-2 scrollbar-none"
            role="tablist"
            aria-label="Inbox filters"
          >
            <button
              v-for="folder in folders"
              :key="folder.value"
              type="button"
              role="tab"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
              :class="
                filter === folder.value
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/60 text-muted-foreground hover:bg-accent hover:text-foreground'
              "
              :aria-selected="filter === folder.value"
              @click="chooseFilter(folder.value)"
            >
              <component :is="folder.icon" class="size-3.5" />
              {{ folder.label }}
              <span
                v-if="unreadIn(folder.value)"
                class="min-w-4 rounded-full px-1 text-center text-[10px] font-semibold tabular-nums"
                :class="filter === folder.value ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-primary text-primary-foreground'"
              >
                {{ unreadIn(folder.value) }}
              </span>
            </button>
          </div>

          <Toolbar v-else variant="wrap" dense class="h-10 shrink-0 border-b border-border/70 px-3">
            <Button
              v-if="!showFolderRail && isDesktop && (!reading || isTable)"
              type="button"
              size="icon-sm"
              variant="ghost"
              class="size-7 shrink-0"
              title="Show filters"
              aria-label="Show filters"
              @click="folderOpen = true"
            >
              <PanelLeft class="size-3.5" />
            </Button>
            <component :is="activeFolder.icon" class="size-3.5 text-primary" />
            <p class="min-w-0 flex-1 truncate text-[13px] font-semibold">{{ activeFolder.label }}</p>
            <span class="text-[11px] text-muted-foreground tabular-nums">{{ entries.length }}</span>
            <Button
              v-if="isWide && reading"
              type="button"
              size="icon-sm"
              variant="ghost"
              class="size-7 shrink-0 text-muted-foreground"
              title="Hide notifications"
              aria-label="Hide notification list"
              @click="listOpen = false"
            >
              <PanelLeftClose class="size-3.5" />
            </Button>
          </Toolbar>

          <div class="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            <div v-if="notifications.isLoading && !notifications.items.length" class="space-y-1 p-2" aria-busy="true" aria-label="Loading inbox">
              <div
                v-for="index in 8"
                :key="index"
                class="flex items-start gap-3 rounded-lg px-2.5 py-2.5"
              >
                <Skeleton class="mt-0.5 size-8 shrink-0 rounded-lg" :delay="index" />
                <div class="min-w-0 flex-1 space-y-2">
                  <div class="flex items-center gap-2">
                    <Skeleton class="h-3.5 min-w-0 flex-1" :delay="index" />
                    <Skeleton class="h-3 w-10 shrink-0" :delay="index + 1" />
                  </div>
                  <Skeleton class="h-3 w-4/5" :delay="index + 1" />
                </div>
              </div>
            </div>
            <EmptyState
              v-else-if="notifications.loadError && !notifications.items.length"
              :icon="Inbox"
              title="Inbox did not load"
              :description="
                !isOnline
                  ? 'You appear to be offline. Connect and try again, or open Inbox once online so it can load for next time.'
                  : notifications.loadError
              "
              class="px-4 py-14"
            >
              <Button variant="outline" @click="retryLoad">Try again</Button>
            </EmptyState>
            <p
              v-else-if="notifications.loadError && notifications.items.length"
              class="mx-3 mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-950 dark:text-amber-100"
              role="status"
            >
              Showing last loaded inbox. {{ notifications.loadError }}
              <button type="button" class="ml-1 font-medium underline" @click="retryLoad">Retry</button>
            </p>
            <EmptyState
              v-else-if="!entries.length"
              :icon="search ? Search : filter === 'unread' ? Inbox : BellOff"
              :title="search ? `Nothing matches “${search}”` : EMPTY[filter].title"
              :description="search ? 'Try other words or another filter.' : EMPTY[filter].description"
              class="px-4 py-14"
            >
              <div class="flex flex-wrap justify-center gap-2">
                <Button v-if="search.trim()" variant="outline" size="sm" @click="search = ''">Clear search</Button>
                <Button
                  v-if="notifications.hasMore && !search.trim()"
                  variant="outline"
                  size="sm"
                  :loading="notifications.isLoadingOlder"
                  @click="notifications.loadOlder()"
                >
                  Load older
                </Button>
              </div>
            </EmptyState>
            <template v-else>
              <template v-for="section in sections" :key="section.label">
                <p class="sticky top-0 z-10 bg-background/95 px-4 pt-3 pb-1 text-[11.5px] font-medium text-muted-foreground backdrop-blur">
                  {{ section.label }}
                </p>
                <button
                  v-for="entry in section.entries"
                  :key="entry.key"
                  type="button"
                  class="relative mx-1.5 flex w-[calc(100%-0.75rem)] items-start gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-accent/60"
                  :class="selectedKey === entry.key && 'bg-accent'"
                  @click="select(entry)"
                >
                  <UserAvatar v-if="entry.latest.actor" :user="entry.latest.actor" size="md" class="mt-0.5 size-8" />
                  <span v-else class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg" :class="kindOf(entry.latest.type).tone">
                    <component :is="kindOf(entry.latest.type).icon" class="size-4" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-baseline gap-2">
                      <span class="min-w-0 flex-1 truncate text-[13px]" :class="isUnread(entry) ? 'font-semibold' : 'font-medium text-foreground/85'">
                        {{ entry.latest.title }}
                        <span v-if="entry.items.length > 1" class="font-normal text-muted-foreground">({{ entry.items.length }})</span>
                      </span>
                      <span class="shrink-0 text-[11px] tabular-nums" :class="isUnread(entry) ? 'font-semibold text-primary' : 'text-muted-foreground'">
                        {{ listTime(entry.latest) }}
                      </span>
                    </span>
                    <span class="flex items-center gap-2">
                      <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                        {{ senderOf(entry.latest) }} · {{ entry.latest.body ? toPlainText(entry.latest.body, 140) : kindOf(entry.latest.type).label }}
                      </span>
                      <span v-if="isUnread(entry)" class="size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />
                    </span>
                  </span>
                </button>
              </template>
              <div v-if="notifications.hasMore" class="flex justify-center px-4 py-3">
                <Button variant="outline" size="sm" :loading="notifications.isLoadingOlder" @click="notifications.loadOlder()">
                  Load older
                </Button>
              </div>
            </template>
          </div>
        </template>

        <template #detail>
          <template v-if="reading">
            <article v-if="paneMode === 'chat'" class="flex min-h-0 min-w-0 flex-1 flex-col">
              <Toolbar variant="wrap" dense class="h-12 shrink-0 border-b border-border px-3 sm:gap-3 sm:px-4">
                <Button v-if="!isWide" variant="ghost" size="icon-sm" aria-label="Back to inbox" @click="selectedKey = null"><ArrowLeft /></Button>
                <template v-if="showPaneRestores">
                  <Button
                    v-if="foldersHiddenWhileReading"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show filters"
                    aria-label="Show filters"
                    @click="folderOpen = true"
                  >
                    <PanelLeft class="size-3.5" />
                    <span class="hidden sm:inline">Filters</span>
                  </Button>
                  <Button
                    v-if="listCollapsed"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show notification list"
                    aria-label="Show notification list"
                    @click="listOpen = true"
                  >
                    <LayoutList class="size-3.5" />
                    <span class="hidden sm:inline">Notifications</span>
                  </Button>
                </template>
                <span class="flex size-9 items-center justify-center rounded-lg" :class="kindOf('support_message').tone"><MessageCircle class="size-4" /></span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-semibold">Vector team</span>
                  <span class="block truncate text-xs text-muted-foreground">Your organization’s conversation with the portal team. Reply right here.</span>
                </span>
                <div id="inbox-chat-actions" class="flex items-center gap-0.5" />
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button variant="ghost" size="icon-sm" aria-label="Chat options"><EllipsisVertical /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" class="w-48">
                    <DropdownMenuItem variant="destructive" @select="supportChat?.clearChat()"><Eraser /> Clear chat</DropdownMenuItem>
                    <DropdownMenuItem @select="removeEntry(reading)"><Trash2 /> Dismiss from Inbox</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </Toolbar>
              <SupportChatThread
                ref="supportChat"
                :key="auth.organization!.id"
                class="min-h-0 flex-1"
                side="organization"
                :organization-id="auth.organization!.id"
                :api="organizationSupportApi"
                actions-to="#inbox-chat-actions"
                notice="Messages here are only between your organization’s admins and the Vector team."
              />
            </article>

            <article v-else-if="paneMode === 'task'" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <Toolbar v-if="showPaneRestores" variant="wrap" dense class="h-10 shrink-0 border-b border-border px-3 sm:px-4">
                <Button
                  v-if="foldersHiddenWhileReading"
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-8 shrink-0 gap-1.5"
                  title="Show filters"
                  aria-label="Show filters"
                  @click="folderOpen = true"
                >
                  <PanelLeft class="size-3.5" />
                  <span class="hidden sm:inline">Filters</span>
                </Button>
                <Button
                  v-if="listCollapsed"
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-8 shrink-0 gap-1.5"
                  title="Show notification list"
                  aria-label="Show notification list"
                  @click="listOpen = true"
                >
                  <LayoutList class="size-3.5" />
                  <span class="hidden sm:inline">Notifications</span>
                </Button>
                <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">Reading with more space</span>
              </Toolbar>
              <IssueDetailView :key="taskKey!" :issue-key="taskKey!" mode="panel" class="min-h-0 flex-1" @close="selectedKey = null" />
            </article>

            <article v-else-if="paneMode === 'project-chat'" class="flex min-h-0 min-w-0 flex-1 flex-col">
              <Toolbar variant="wrap" dense class="h-12 shrink-0 border-b border-border px-3 sm:gap-2.5 sm:px-4">
                <Button v-if="!isWide" variant="ghost" size="icon-sm" aria-label="Back to inbox" @click="selectedKey = null"><ArrowLeft /></Button>
                <template v-if="showPaneRestores">
                  <Button
                    v-if="foldersHiddenWhileReading"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show filters"
                    aria-label="Show filters"
                    @click="folderOpen = true"
                  >
                    <PanelLeft class="size-3.5" />
                    <span class="hidden sm:inline">Filters</span>
                  </Button>
                  <Button
                    v-if="listCollapsed"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show notification list"
                    aria-label="Show notification list"
                    @click="listOpen = true"
                  >
                    <LayoutList class="size-3.5" />
                    <span class="hidden sm:inline">Notifications</span>
                  </Button>
                </template>
                <UserAvatar v-if="reading.latest.actor" :user="reading.latest.actor" size="md" class="size-7" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[13px] font-semibold">{{ reading.latest.title }}</span>
                  <span class="block truncate text-[11.5px] text-muted-foreground">
                    {{ timeAgo(reading.latest.createdAt) || formatDate(reading.latest.createdAt, 'd MMM, HH:mm') }}
                  </span>
                </span>
                <Button variant="ghost" size="sm" class="text-muted-foreground hover:text-destructive" @click="removeEntry(reading)"><Trash2 /> Dismiss</Button>
                <Button variant="outline" size="sm" @click="openLink(reading)">Open full chat <ArrowUpRight /></Button>
              </Toolbar>
              <ProjectChatPage :key="chatTarget!.projectId" :project-id="chatTarget!.projectId" :message-id="chatTarget!.messageId" embedded class="min-h-0 flex-1" />
            </article>

            <article v-else class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <Toolbar v-if="!isWide || showPaneRestores" variant="wrap" dense class="h-12 shrink-0 border-b border-border px-3">
                <Button v-if="!isWide" variant="ghost" size="icon-sm" aria-label="Back to inbox" @click="selectedKey = null"><ArrowLeft /></Button>
                <template v-if="showPaneRestores">
                  <Button
                    v-if="foldersHiddenWhileReading"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show filters"
                    aria-label="Show filters"
                    @click="folderOpen = true"
                  >
                    <PanelLeft class="size-3.5" />
                    <span class="hidden sm:inline">Filters</span>
                  </Button>
                  <Button
                    v-if="listCollapsed"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-8 shrink-0 gap-1.5"
                    title="Show notification list"
                    aria-label="Show notification list"
                    @click="listOpen = true"
                  >
                    <LayoutList class="size-3.5" />
                    <span class="hidden sm:inline">Notifications</span>
                  </Button>
                </template>
                <span v-if="!isWide" class="truncate text-sm font-semibold">Notification</span>
              </Toolbar>
              <NotificationDetail
                class="min-h-0 flex-1"
                :latest="reading.latest"
                :items="reading.items"
                :unread="isUnread(reading)"
                :related="related"
                @open="openLink(reading)"
                @read="markEntryRead(reading)"
                @remove="removeEntry(reading)"
                @select="selectNotification"
              />
            </article>
          </template>
        </template>
      </SplitPane>
    </div>
  </PageFrame>
</template>
