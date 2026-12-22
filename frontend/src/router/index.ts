import { createRouter, createWebHistory, isNavigationFailure, NavigationFailureType, type RouteRecordRaw } from 'vue-router'
import { endNavigation, hideLoader, startNavigation, useAppLoader } from '@/composables/useAppLoader'
import { adminRoutes } from '@/modules/admin/admin.routes'
import { authRoutes } from '@/modules/auth/auth.routes'
import { automationRoutes } from '@/modules/automation/automation.routes'
import { backlogRoutes } from '@/modules/backlog/backlog.routes'
import { boardRoutes } from '@/modules/board/board.routes'
import { calendarRoutes } from '@/modules/calendar/calendar.routes'
import { collaborationRoutes } from '@/modules/chat/chat.routes'
import { dashboardRoutes } from '@/modules/dashboard/dashboard.routes'
import { dependencyRoutes } from '@/modules/dependencies/dependencies.routes'
import { roadmapRoutes } from '@/modules/roadmap/roadmap.routes'
import { releaseRoutes } from '@/modules/releases/releases.routes'
import { goalRoutes } from '@/modules/goals/goals.routes'
import { attendanceRoutes } from '@/modules/attendance/attendance.routes'
import { timesheetRoutes } from '@/modules/timesheets/timesheets.routes'
import { portfolioRoutes } from '@/modules/portfolio/portfolio.routes'
import { wikiRoutes } from '@/modules/wiki/wiki.routes'
import { planRoutes } from '@/modules/plan/plan.routes'
import { departmentRoutes } from '@/modules/departments/departments.routes'
import { secretSantaRoutes } from '@/modules/secret-santa/secret-santa.routes'
import { issueRoutes, projectIssueRoutes } from '@/modules/issues/issues.routes'
import { legalRoutes } from '@/modules/legal/legal.routes'
import { marketingRoutes } from '@/modules/marketing/marketing.routes'
import { meetingGuestRoutes, meetingRoutes } from '@/modules/meetings/meetings.routes'
import { publicShareRoutes } from '@/modules/shares/shares.routes'
import { publicIntakeRoutes } from '@/modules/intake/intake.routes'
import { embedRoutes } from '@/modules/embed/embed.routes'
import { messageRoutes } from '@/modules/messages/messages.routes'
import { notificationRoutes } from '@/modules/notifications/notifications.routes'
import { projectRoutes, projectSettingsRoutes } from '@/modules/projects/projects.routes'
import { globalReportRoutes, reportRoutes } from '@/modules/reports/reports.routes'
import { searchRoutes } from '@/modules/search/search.routes'
import { settingsRoutes } from '@/modules/settings/settings.routes'
import { superAdminRoutes } from '@/modules/super-admin/super-admin.routes'
import { supportCallRoutes } from '@/modules/support/support.routes'
import { helpRoutes } from '@/modules/help/help.routes'
import type { PlanFeatureKey } from '@/lib/plan-features'
import { organizationsApi } from '@/modules/auth/auth.api'
import { useAuthStore } from '@/modules/auth/auth.store'
import { toast } from 'vue-sonner'

declare module 'vue-router' {
  interface RouteMeta {
    /** Requires a signed-in user (inherited by children). */
    requiresAuth?: boolean
    /** Only for signed-out visitors (login, register...). */
    guestOnly?: boolean
    /** Title shown in the mobile top bar and the document title. */
    title?: string
    /** Shows a back button instead of the brand in the mobile top bar. */
    mobileBack?: boolean
    /** Full-screen task pages (forms) on mobile: the bottom tab bar is hidden. */
    hideMobileTabBar?: boolean
    /** Page fills the mobile viewport (chat, board, messages); main does not page-scroll. */
    fillHeight?: boolean
    /** Organization administration (settings, people). */
    requiresWorkspaceAdmin?: boolean
    /** Signed-in pages that work before the person belongs to any organization. */
    allowWithoutOrganization?: boolean
    /** Only for the portal's super admin (SUPER_ADMIN_EMAIL). */
    requiresSuperAdmin?: boolean
    /** Needs at least one of these plan features in the current organization. */
    requiresFeature?: PlanFeatureKey[]
  }
}

/**
 * `example.com/acme/anything` opens "anything" inside the Acme organization, switching to it first when needed,
 * so links shared from one organization never open in another. App pages always win over this route
 * (static paths rank higher), and the server reserves every page name so no organization can take one.
 */
const organizationLinkRoute: RouteRecordRaw = {
  path: '/:slug([a-z0-9][a-z0-9-]{1,38}[a-z0-9])/:rest(.*)*',
  name: 'organization-link',
  component: () => import('@/layouts/NotFoundPage.vue'),
  meta: { requiresAuth: true, allowWithoutOrganization: true },
  beforeEnter: async (to) => {
    const auth = useAuthStore()
    // The super admin belongs to no organization; organization links open in the normal account's tabs.
    if (auth.isSuperAdmin) return { name: 'super-admin' }
    const slug = String(to.params.slug).toLowerCase()
    const rest = Array.isArray(to.params.rest) ? to.params.rest.join('/') : String(to.params.rest ?? '')
    const query = new URLSearchParams(Object.entries(to.query).flatMap(([key, value]) => (typeof value === 'string' ? [[key, value]] : []))).toString()
    const target = `/${rest}${query ? `?${query}` : ''}${to.hash}`
    const organization = auth.organizations.find((item) => item.slug === slug)
    if (!organization) {
      // A real organization the person is not part of gets an explanation; anything else is a plain "page not found".
      const exists = await organizationsApi.publicInfo(slug).then(() => true, () => false)
      if (!exists) return true
      toast.error(`You are not a member of “${slug}”`, { description: 'Ask one of its admins to invite you.' })
      return auth.organization ? { name: 'home' } : { name: 'organization-create' }
    }
    if (organization.id === auth.organization?.id) return target
    await auth.switchOrganization(organization.id, target)
    return false
  },
}

/** Organization links used to start with /o/; keep them working. */
const legacyOrganizationLinkRoute: RouteRecordRaw = {
  path: '/o/:slug/:rest(.*)*',
  redirect: (to) => {
    const rest = Array.isArray(to.params.rest) ? to.params.rest.join('/') : String(to.params.rest ?? '')
    return { path: `/${String(to.params.slug).toLowerCase()}${rest ? `/${rest}` : ''}`, query: to.query, hash: to.hash }
  },
}

const routes: RouteRecordRaw[] = [
  {
    path: '/account',
    component: () => import('@/layouts/AuthLayout.vue'),
    redirect: '/login',
    children: authRoutes,
  },
  {
    path: '/',
    component: () => import('@/layouts/AppShell.vue'),
    meta: { requiresAuth: true },
    children: [
      ...dashboardRoutes,
      ...projectRoutes,
      {
        path: 'projects/:projectId',
        component: () => import('@/modules/projects/pages/ProjectLayout.vue'),
        props: true,
        children: [
          { path: '', name: 'project', redirect: (to) => ({ name: 'project-board', params: to.params }) },
          ...boardRoutes,
          ...backlogRoutes,
          ...projectIssueRoutes,
          ...dependencyRoutes,
          ...roadmapRoutes,
          ...releaseRoutes,
          ...collaborationRoutes,
          ...reportRoutes,
          ...automationRoutes,
          ...projectSettingsRoutes,
        ],
      },
      ...issueRoutes,
      ...globalReportRoutes,
      ...notificationRoutes,
      ...searchRoutes,
      ...settingsRoutes,
      ...helpRoutes,
      ...adminRoutes,
      ...departmentRoutes,
      ...secretSantaRoutes,
      ...goalRoutes,
      ...attendanceRoutes,
      ...timesheetRoutes,
      ...portfolioRoutes,
      ...wikiRoutes,
      ...planRoutes,
      ...calendarRoutes,
      ...messageRoutes,
      ...meetingRoutes,
      {
        path: 'upgrade',
        name: 'feature-locked',
        component: () => import('@/layouts/FeatureLockedPage.vue'),
        meta: { title: 'Upgrade', mobileBack: true },
      },
    ],
  },
  ...legalRoutes,
  ...marketingRoutes,
  ...meetingGuestRoutes,
  ...publicShareRoutes,
  ...publicIntakeRoutes,
  ...embedRoutes,
  ...superAdminRoutes,
  ...supportCallRoutes,
  legacyOrganizationLinkRoute,
  organizationLinkRoute,
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/layouts/NotFoundPage.vue') },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, from, savedPosition) => {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, top: 80, behavior: 'smooth' }
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

// Page-load feedback: the top bar (and, for slow pages, the floating loader) runs from the start of a navigation
// until the page has arrived. Lazy route chunks are what make a first visit take a moment.
const loader = useAppLoader()

router.beforeEach(() => {
  startNavigation()
})

router.beforeEach((to) => {
  const auth = useAuthStore()
  if (to.matched.some((record) => record.meta.requiresAuth) && !auth.isAuthenticated) {
    // Guests hitting the app root see the marketing home; deep links still go to login.
    if (to.path === '/' || to.name === 'home') return { name: 'landing' }
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.meta.guestOnly && auth.isAuthenticated) return { name: 'home' }
  if (to.meta.requiresSuperAdmin && !auth.isSuperAdmin) return { name: 'home' }
  const needsOrganization = to.matched.some((record) => record.meta.requiresAuth) && !to.matched.some((record) => record.meta.allowWithoutOrganization)
  if (needsOrganization && auth.isAuthenticated && !auth.organization) return { name: auth.isSuperAdmin ? 'super-admin' : 'organization-create' }
  if (needsOrganization && auth.isOrganizationBlocked) return { name: 'organization-pending' }
  if (to.name === 'organization-pending' && !auth.isOrganizationBlocked) return { name: 'home' }
  if (
    auth.isAuthenticated &&
    auth.user?.mfaSetupRequired &&
    to.name !== 'settings' &&
    !to.matched.some((record) => record.meta.guestOnly || record.meta.allowWithoutOrganization)
  ) {
    return { name: 'settings', query: { tab: 'security' } }
  }
  const requiredFeatures = to.meta.requiresFeature
  if (requiredFeatures?.length && !requiredFeatures.some(auth.hasFeature)) {
    return { name: 'feature-locked', query: { feature: requiredFeatures } }
  }
  if (to.meta.requiresWorkspaceAdmin && !auth.canAccessWorkspaceAdmin) return { name: 'home' }
  if (to.name === 'organization-create' && auth.isSuperAdmin) return { name: 'super-admin' }
  if (to.name === 'organization-create' && auth.isAuthenticated && !auth.canCreateOrganization) return { name: 'home' }
  return true
})

router.afterEach((to, _from, failure) => {
  // A navigation replaced by a newer one is not the end of loading; the newer one finishes it.
  if (isNavigationFailure(failure, NavigationFailureType.cancelled)) return
  endNavigation()
  // Signing in keeps the full-screen loader up until the first page after sign-in has actually opened.
  if (loader.state.kind === 'signin' && !to.meta.guestOnly) hideLoader()
})

router.onError(() => {
  endNavigation()
  hideLoader({ immediately: true })
})

router.afterEach((to) => {
  const title = [...to.matched].reverse().find((record) => record.meta.title)?.meta.title
  document.title = title ? `${title} · Vector` : 'Vector'
})
