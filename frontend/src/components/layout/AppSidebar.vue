<script setup lang="ts">
import { useStorage } from '@vueuse/core'
import { BarChart3, BookOpen, CalendarCheck, CalendarDays, ChevronRight, ChevronsLeft, ChevronsRight, CircleHelp, ClipboardClock, ClipboardList, Gift, House, Inbox, LayoutGrid, ListTodo, MessageCircle, Network, Plus, Target, UserPlus, Users, UsersRound, Video } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useDevice } from '@/composables/useDevice'
import { useAuthStore } from '@/modules/auth/auth.store'
import { useMyTeamHome } from '@/modules/dashboard/composables/useMyTeamHome'
import { useMessagesStore } from '@/modules/messages/messages.store'
import { useNotificationsStore } from '@/modules/notifications/notifications.store'
import CreateProjectDialog from '@/modules/projects/components/CreateProjectDialog.vue'
import { useProjectsStore } from '@/modules/projects/projects.store'
import { useSecretSantaSeason } from '@/modules/secret-santa/secret-santa.season'
import { useUiStore } from '@/stores/ui.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { normalizePeopleLabel } from '@/lib/people-label'
import BrandMark from './BrandMark.vue'
import OrganizationSwitcher from './OrganizationSwitcher.vue'
import SidebarLink from './SidebarLink.vue'
import UserMenu from './UserMenu.vue'

defineEmits<{ showShortcuts: [] }>()

const route = useRoute()
const ui = useUiStore()
const projects = useProjectsStore()
const notifications = useNotificationsStore()
const messages = useMessagesStore()
const auth = useAuthStore()
const workspace = useWorkspaceStore()
const { isTablet } = useDevice()
const peopleLabel = computed(() => normalizePeopleLabel(workspace.settings.peopleLabel))
const myTeam = useMyTeamHome()
const secretSanta = useSecretSantaSeason()

const isCollapsed = useStorage('vector.sidebar.collapsed', false)

const canManageStructure = computed(() => auth.isOrganizationAdmin || auth.hasPermission('workspace.structure'))
const showMyTeamNav = computed(() => !canManageStructure.value && Boolean(myTeam.primary.value))

let stopSantaLive: (() => void) | null = null

onMounted(() => {
  if (!canManageStructure.value) void myTeam.load().catch(() => undefined)
  void secretSanta.load(true)
  stopSantaLive = secretSanta.bindLive()
})

onUnmounted(() => {
  stopSantaLive?.()
  stopSantaLive = null
})

watch(
  () => auth.organization?.id,
  () => {
    void secretSanta.load(true)
  },
)
/** Tablets keep the icon rail so the page has room; the user can still expand. */
watch(isTablet, (tablet) => {
  if (tablet) isCollapsed.value = true
}, { immediate: true })
/** Which sections are folded away, remembered per device. */
const folded = useStorage<Record<string, boolean>>('vector.sidebar.folded', {})
const toggle = (section: string) => (folded.value = { ...folded.value, [section]: !folded.value[section] })
const isCreateProjectOpen = computed({
  get: () => ui.isCreateProjectOpen,
  set: (value: boolean) => {
    ui.isCreateProjectOpen = value
  },
})

const activeProjectId = computed(() => (typeof route.params.projectId === 'string' ? route.params.projectId : null))

/** Long project lists show the first few (plus the open one) until "Show all". */
const PROJECT_LIMIT = 6
const showAllProjects = ref(false)
const visibleProjects = computed(() => {
  const all = projects.joinedProjects
  if (showAllProjects.value || all.length <= PROJECT_LIMIT + 1) return all
  const first = all.slice(0, PROJECT_LIMIT)
  const open = all.find((project) => project.id === activeProjectId.value)
  return open && !first.includes(open) ? [...first, open] : first
})
const hiddenProjectCount = computed(() => projects.joinedProjects.length - visibleProjects.value.length)

const showStandupRollup = computed(
  () =>
    auth.hasFeature('chat') &&
    projects.joinedProjects.some((project) => project.myRole === 'admin' || project.leadId === auth.user?.id),
)

const workspaceLinks = computed(() => [
  { name: 'standup-rollup', label: 'Standup rollup', icon: ClipboardList, show: showStandupRollup.value, locked: false as boolean, to: { name: 'standup-rollup' } as const },
  {
    name: 'calendar',
    label: 'Calendar',
    icon: CalendarDays,
    show: true,
    locked: !auth.hasFeature('calendar'),
    to: auth.hasFeature('calendar') ? ({ name: 'calendar' } as const) : ({ name: 'feature-locked', query: { feature: 'calendar' } } as const),
  },
  {
    name: 'meetings',
    label: 'Meetings',
    icon: Video,
    show: true,
    locked: !auth.hasFeature('meetings'),
    to: auth.hasFeature('meetings') ? ({ name: 'meetings' } as const) : ({ name: 'feature-locked', query: { feature: 'meetings' } } as const),
  },
  {
    name: 'attendance',
    label: 'Attendance',
    icon: CalendarCheck,
    show: true,
    locked: !auth.hasFeature('attendance'),
    to: auth.hasFeature('attendance')
      ? ({ name: 'attendance' } as const)
      : ({ name: 'feature-locked', query: { feature: 'attendance' } } as const),
    matchNames: ['attendance', 'attendance-team', 'attendance-hr'],
  },
  {
    name: 'timesheets',
    label: 'Timesheets',
    icon: ClipboardClock,
    show: true,
    locked: !auth.hasFeature('timesheets'),
    to: auth.hasFeature('timesheets')
      ? ({ name: 'timesheets' } as const)
      : ({ name: 'feature-locked', query: { feature: 'timesheets' } } as const),
    matchNames: ['timesheets', 'timesheets-review'],
  },
  {
    name: 'reports',
    label: 'Reports',
    icon: BarChart3,
    show: true,
    locked: !auth.hasFeature('reports'),
    to: auth.hasFeature('reports')
      ? ({ name: 'reports' } as const)
      : ({ name: 'feature-locked', query: { feature: 'reports' } } as const),
    shortcut: 'G R',
    exact: true,
  },
  {
    name: 'goals',
    label: 'Goals',
    icon: Target,
    show: true,
    locked: !auth.hasFeature('goals'),
    to: auth.hasFeature('goals') ? ({ name: 'goals' } as const) : ({ name: 'feature-locked', query: { feature: 'goals' } } as const),
    matchNames: ['goals', 'goal'],
  },
  {
    name: 'portfolio',
    label: 'Portfolio',
    icon: LayoutGrid,
    show: true,
    locked: !auth.hasFeature('portfolio'),
    to: auth.hasFeature('portfolio')
      ? ({ name: 'portfolio' } as const)
      : ({ name: 'feature-locked', query: { feature: 'portfolio' } } as const),
  },
  {
    name: 'wiki',
    label: 'Wiki',
    icon: BookOpen,
    show: true,
    locked: !auth.hasFeature('wiki'),
    to: auth.hasFeature('wiki')
      ? ({ name: 'wiki' } as const)
      : ({ name: 'feature-locked', query: { feature: 'wiki' } } as const),
    matchNames: ['wiki', 'wiki-page'],
  },
  {
    name: 'people',
    label: peopleLabel.value,
    icon: Users,
    show: auth.hasPermission('workspace.people'),
    locked: false,
    to: { name: 'workspace-admin', query: { tab: 'people' } } as const,
    matchNames: ['member-profile'],
    queryMatch: { tab: 'people' },
  },
  {
    name: 'departments',
    label: 'Departments',
    icon: Network,
    show: canManageStructure.value,
    locked: false,
    to: { name: 'departments' } as const,
  },
  {
    name: 'secret-santa',
    label: 'Secret Santa',
    icon: Gift,
    show: secretSanta.menuVisible.value || (auth.isOrganizationAdmin && !auth.hasFeature('calendar')),
    locked: false,
    to: { name: 'secret-santa' } as const,
  },
  {
    name: 'my-team',
    label: 'My team',
    icon: UsersRound,
    show: showMyTeamNav.value,
    locked: false,
    to: myTeam.primary.value
      ? ({ name: 'team', params: { teamId: myTeam.primary.value.id } } as const)
      : ({ name: 'home' } as const),
  },
])

const messagesLink = computed(() =>
  messages.isAvailable
    ? { to: { name: 'messages' as const }, locked: false }
    : {
        to: { name: 'feature-locked' as const, query: { feature: ['directMessages', 'teamChat'] as string[] } },
        locked: true,
      },
)

const openCreateIssue = () => ui.openCreateIssue({ projectId: activeProjectId.value ?? undefined })
</script>

<template>
  <aside
    :class="[isCollapsed ? 'w-16' : 'w-60']"
    class="relative flex shrink-0 flex-col text-sidebar-foreground transition-[width] duration-200"
    aria-label="Main navigation"
  >
    <!-- Brand wash — same soft mesh language as marketing, clipped to the nav column. -->
    <div class="pointer-events-none absolute inset-x-0 top-0 h-40 sidebar-brand-wash" aria-hidden="true" />

    <div class="relative flex h-14 items-center justify-between gap-1 px-2.5">
      <OrganizationSwitcher :compact="isCollapsed" />
      <Tooltip v-if="!isCollapsed">
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon-sm" class="text-muted-foreground hover:text-foreground" aria-label="Collapse sidebar" @click="isCollapsed = true">
            <ChevronsLeft />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Collapse sidebar</TooltipContent>
      </Tooltip>
    </div>

    <div class="relative px-2.5 pb-1.5">
      <Button
        v-if="!isCollapsed"
        variant="outline"
        class="w-full justify-start border-primary/20 bg-primary/[0.06] text-foreground shadow-none hover:bg-primary/[0.1]"
        @click="openCreateIssue"
      >
        <Plus class="text-primary" />
        Create task
        <kbd class="ml-auto rounded-[4px] border border-border/80 bg-background/70 px-1.5 font-sans text-[10px] font-medium text-muted-foreground">C</kbd>
      </Button>
      <Tooltip v-else>
        <TooltipTrigger as-child>
          <Button
            variant="outline"
            size="icon"
            class="w-full border-primary/20 bg-primary/[0.06] hover:bg-primary/[0.1]"
            aria-label="Create task"
            @click="openCreateIssue"
          >
            <Plus class="text-primary" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Create task (C)</TooltipContent>
      </Tooltip>
    </div>

    <nav class="relative flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2.5 py-2 scrollbar-thin">
      <!-- Workday: the loop people run every morning -->
      <SidebarLink :to="{ name: 'home' }" label="Home" :icon="House" shortcut="G H" :collapsed="isCollapsed" exact />
      <SidebarLink :to="{ name: 'inbox' }" label="Inbox" :icon="Inbox" shortcut="G I" :badge="notifications.unreadCount" :collapsed="isCollapsed" />
      <SidebarLink :to="{ name: 'issues' }" label="Tasks" :icon="ListTodo" shortcut="G A" :collapsed="isCollapsed" />
      <SidebarLink
        :to="messagesLink.to"
        label="Messages"
        :icon="MessageCircle"
        :badge="messages.isAvailable ? messages.unreadTotal : 0"
        :collapsed="isCollapsed"
        :locked="messagesLink.locked"
      />

      <!-- Workday: standup, calendar, meetings, and related day-to-day tools -->
      <button
        v-if="!isCollapsed"
        type="button"
        class="group/section mt-4 mb-0.5 flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        :aria-expanded="!folded.workspace"
        @click="toggle('workspace')"
      >
        Workday
        <ChevronRight class="size-3 transition-transform" :class="!folded.workspace && 'rotate-90'" />
      </button>
      <div v-else class="mx-2 my-3 border-t border-sidebar-border" />
      <template v-if="isCollapsed || !folded.workspace">
        <template v-for="link in workspaceLinks" :key="link.name">
          <SidebarLink
            v-if="link.show"
            :to="link.to"
            :label="link.label"
            :icon="link.icon"
            :shortcut="link.shortcut"
            :exact="link.exact"
            :match-names="link.matchNames"
            :query-match="'queryMatch' in link ? link.queryMatch : undefined"
            :collapsed="isCollapsed"
            :locked="link.locked"
          />
        </template>
      </template>

      <!-- Projects: same fold control as Workday; + still creates a project -->
      <div v-if="!isCollapsed" class="group/section mt-4 mb-0.5 flex h-6 items-center gap-0.5 pr-1">
        <button
          type="button"
          class="flex h-6 min-w-0 flex-1 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          :aria-expanded="!folded.projects"
          @click="toggle('projects')"
        >
          Projects
          <ChevronRight class="size-3 shrink-0 transition-transform" :class="!folded.projects && 'rotate-90'" />
        </button>
        <Tooltip>
          <TooltipTrigger as-child>
            <RouterLink
              :to="{ name: 'projects' }"
              class="flex size-5 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground"
              aria-label="All projects"
            >
              <LayoutGrid class="size-3.5" />
            </RouterLink>
          </TooltipTrigger>
          <TooltipContent side="right">All projects (G P)</TooltipContent>
        </Tooltip>
        <Button
          variant="ghost"
          size="icon-sm"
          class="size-5 text-muted-foreground opacity-0 transition-opacity group-hover/section:opacity-100 focus-visible:opacity-100"
          aria-label="New project"
          title="New project"
          @click="isCreateProjectOpen = true"
        >
          <Plus class="size-3.5" />
        </Button>
      </div>
      <div v-else class="mx-2 my-3 border-t border-sidebar-border" />

      <template v-if="isCollapsed || !folded.projects">
        <SidebarLink
          v-for="project in visibleProjects"
          :key="project.id"
          :to="{ name: 'project-board', params: { projectId: project.id } }"
          :label="project.name"
          :color="project.color"
          :collapsed="isCollapsed"
        />
        <button
          v-if="!isCollapsed && (hiddenProjectCount > 0 || showAllProjects)"
          type="button"
          class="flex h-8 items-center rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground"
          @click="showAllProjects = !showAllProjects"
        >
          {{ showAllProjects ? 'Show less' : `Show all (${hiddenProjectCount} more)` }}
        </button>
        <button
          v-if="!isCollapsed && !projects.joinedProjects.length"
          type="button"
          class="flex h-8 items-center gap-2.5 rounded-lg border border-dashed border-border px-2 text-[13px] text-muted-foreground transition-colors hover:border-input hover:text-foreground"
          @click="isCreateProjectOpen = true"
        >
          <Plus class="size-4" /> Create your first project
        </button>
      </template>
    </nav>

    <div class="relative space-y-1 border-t border-sidebar-border/70 p-2">
      <!-- Product mark so the signed-in shell still reads as Vector, not a grey admin chrome. -->
      <div
        class="mb-1 flex items-center gap-2 px-2"
        :class="isCollapsed ? 'justify-center px-0' : ''"
        aria-hidden="true"
      >
        <span class="relative flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-[5px] bg-brand text-white shadow-glow">
          <span class="pointer-events-none absolute inset-0" style="background: radial-gradient(circle at 15% 5%, rgb(255 255 255 / 0.28), transparent 60%)" />
          <BrandMark class="relative size-3.5" />
        </span>
        <span v-if="!isCollapsed" class="truncate text-[11px] font-semibold tracking-wide text-muted-foreground">
          <span class="text-brand">Vector</span>
        </span>
      </div>
      <SidebarLink :to="{ name: 'help' }" label="Help & guide" :icon="CircleHelp" :collapsed="isCollapsed" />
      <!-- Growing the team is one click away for admins -->
      <Tooltip v-if="auth.hasPermission('workspace.people')" :disabled="!isCollapsed">
        <TooltipTrigger as-child>
          <RouterLink
            :to="{ name: 'workspace-admin', query: { tab: 'people' } }"
            class="flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
            :class="isCollapsed && 'justify-center px-0'"
          >
            <UserPlus class="size-4 shrink-0 text-muted-foreground" />
            <span v-if="!isCollapsed">Invite {{ peopleLabel.toLowerCase() }}</span>
          </RouterLink>
        </TooltipTrigger>
        <TooltipContent side="right">Invite {{ peopleLabel.toLowerCase() }}</TooltipContent>
      </Tooltip>
      <Tooltip v-if="isCollapsed">
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon" class="w-full text-muted-foreground hover:text-foreground" aria-label="Expand sidebar" @click="isCollapsed = false">
            <ChevronsRight />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Expand sidebar</TooltipContent>
      </Tooltip>
      <UserMenu :collapsed="isCollapsed" @show-shortcuts="$emit('showShortcuts')" />
    </div>

    <CreateProjectDialog v-model:open="isCreateProjectOpen" />
  </aside>
</template>
