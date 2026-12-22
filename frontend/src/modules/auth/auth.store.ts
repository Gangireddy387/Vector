import { isAxiosError } from 'axios'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  currentTokenKey,
  EMBED_FLAG_KEY,
  EMBED_ORG_KEY,
  EMBED_PK_KEY,
  EMBED_TOKEN_KEY,
  getStoredToken,
  isEmbedSession,
  isInIframe,
  isSuperAdminTab,
  markEmbedSession,
  ORGANIZATION_STORAGE_KEY,
  setStoredOrganizationId,
  setStoredToken,
  SUPER_ADMIN_TOKEN_KEY,
  TOKEN_STORAGE_KEY,
  useTokenKey,
} from '@/lib/http'
import type { PlanFeatureKey } from '@/lib/plan-features'
import { hideLoader, showLoader } from '@/composables/useAppLoader'
import { http } from '@/lib/http'
import { clearPwaApiCaches } from '@/lib/pwa-caches'
import { connectRealtime, disconnectRealtime, getSocket, onSocketChange } from '@/lib/realtime'
import type { OrgPermission, OrganizationSummary, User, WorkspaceSettings } from '@/types/models'
import {
  authApi,
  isMfaChallenge,
  organizationsApi,
  type LoginResult,
  type ProfileChanges,
  type RegisterPayload,
  type Session,
  type SessionState,
} from './auth.api'
import { captureSignInLocation } from './sign-in-location'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(getStoredToken())
  const user = ref<User | null>(null)
  /** The organization this browser works in; every API request is scoped to it. */
  const organization = ref<OrganizationSummary | null>(null)
  const organizations = ref<OrganizationSummary[]>([])
  const isAuthenticated = computed(() => Boolean(token.value && user.value))
  const isOrganizationAdmin = computed(() => organization.value?.role === 'admin')
  const isSuperAdmin = computed(() => Boolean(user.value?.isSuperAdmin))
  /** Mirrors the server: admins create organizations; people in none yet may create their first. The super admin reviews them instead. */
  const canCreateOrganization = computed(
    () => !isSuperAdmin.value && (!organizations.value.length || organizations.value.some((item) => item.role === 'admin')),
  )
  /** The current organization exists but the super admin has not approved it (pending or rejected). */
  const isOrganizationBlocked = computed(() => Boolean(organization.value && organization.value.status !== 'approved'))
  /** Whether the current organization's plan includes a feature (no plan information means full access). */
  const hasFeature = (key: PlanFeatureKey) => organization.value?.entitlements?.features?.[key] ?? true
  /** Built-in admin, or a custom role that includes the permission. */
  const hasPermission = (permission: OrgPermission) =>
    isOrganizationAdmin.value || Boolean(organization.value?.permissions?.includes(permission))
  /** Can open organization settings (any delegated workspace permission). */
  const canAccessWorkspaceAdmin = computed(
    () =>
      isOrganizationAdmin.value ||
      Boolean(
        organization.value?.permissions?.some((permission) =>
          [
            'workspace.manage',
            'workspace.people',
            'workspace.roles',
            'workspace.billing',
            'workspace.structure',
            'workspace.audit',
            'workspace.support',
          ].includes(permission),
        ),
      ),
  )

  function applyState(state: SessionState) {
    user.value = state.user
    organization.value = state.organization
    organizations.value = state.organizations
    // The super admin works outside organizations; leave the normal account's current organization alone.
    if (isSuperAdminTab() && !isEmbedSession()) return
    setStoredOrganizationId(state.organization?.id ?? null)
  }

  /** The super admin's sign-in is stored apart from normal accounts, so both can stay open in different tabs. */
  function applySession(session: Session) {
    // Full-screen "signing you in" until the first page has opened (the router hides it).
    if (!isEmbedSession()) showLoader('signin')
    useTokenKey(session.user.isSuperAdmin ? SUPER_ADMIN_TOKEN_KEY : TOKEN_STORAGE_KEY)
    token.value = session.token
    setStoredToken(session.token)
    applyState(session)
    connectRealtime()
  }

  /**
   * Tabs using the same sign-in share it (and the normal account's current organization). When another tab signs in
   * as someone else, signs out or switches organization, this tab reloads so it never shows one account while acting as another.
   * Partner embeds use sessionStorage and ignore these events so a normal login never swaps the iframe user (and vice versa).
   */
  window.addEventListener('storage', (event) => {
    if (isEmbedSession()) return
    if (event.key === currentTokenKey() && event.newValue !== token.value) {
      window.location.replace(event.newValue ? (isSuperAdminTab() ? '/super-admin' : '/') : isSuperAdminTab() ? '/login?redirect=/super-admin' : '/login')
    } else if (event.key === ORGANIZATION_STORAGE_KEY && !isSuperAdminTab() && token.value && event.newValue !== organization.value?.id) {
      window.location.reload()
    }
  })

  let embedWatchTimer: ReturnType<typeof setInterval> | null = null
  let stopEmbedSocketWatch: (() => void) | null = null

  /** Clears embed tokens. Keeps the embed flag while still inside an iframe so we never fall back to localStorage. */
  function clearEmbedTokens() {
    try {
      sessionStorage.removeItem(EMBED_PK_KEY)
      sessionStorage.removeItem(EMBED_TOKEN_KEY)
      sessionStorage.removeItem(EMBED_ORG_KEY)
      if (!isInIframe()) sessionStorage.removeItem(EMBED_FLAG_KEY)
    } catch {
      /* ignore */
    }
  }

  function stopEmbedSessionWatch() {
    if (embedWatchTimer) {
      clearInterval(embedWatchTimer)
      embedWatchTimer = null
    }
    stopEmbedSocketWatch?.()
    stopEmbedSocketWatch = null
    getSocket()?.off('embed:revoked')
  }

  function endEmbedSession() {
    if (!isEmbedSession()) return
    stopEmbedSessionWatch()
    void logout('/embed?ended=1')
  }

  /**
   * Partner iframes: listen for embed:revoked (instant) and poll access by publishable key (backup).
   * Polling works even for older sessions that predate JWT embed claims.
   */
  function startEmbedSessionWatch() {
    stopEmbedSessionWatch()
    if (!isEmbedSession()) return

    const onRevoked = () => endEmbedSession()
    stopEmbedSocketWatch = onSocketChange((socket) => {
      socket?.off('embed:revoked', onRevoked)
      socket?.on('embed:revoked', onRevoked)
    })

    const checkAccess = async () => {
      if (!token.value) return
      const pk = sessionStorage.getItem(EMBED_PK_KEY)
      if (pk) {
        try {
          const { data } = await http.get<{ enabled: boolean }>(`/embed/apps/${encodeURIComponent(pk)}/access`)
          if (data?.enabled === false) {
            endEmbedSession()
            return
          }
        } catch {
          /* network blip — keep watching */
        }
      }
      try {
        await authApi.me()
      } catch (error) {
        if (isAuthError(error)) endEmbedSession()
      }
    }

    void checkAccess()
    embedWatchTimer = setInterval(() => {
      void checkAccess()
    }, 2_000)
  }

  function clearSession() {
    stopEmbedSessionWatch()
    const embed = isEmbedSession()
    token.value = null
    user.value = null
    organization.value = null
    organizations.value = []
    // Embed clears sessionStorage only — never wipe the normal tab’s localStorage login.
    setStoredToken(null)
    setStoredOrganizationId(null)
    if (embed) clearEmbedTokens()
    else if (currentTokenKey() !== TOKEN_STORAGE_KEY) localStorage.removeItem(TOKEN_STORAGE_KEY)
    disconnectRealtime()
    void clearPwaApiCaches()
  }

  /**
   * Signs out and reloads the app on the sign-in page. The reload matters: every store (projects, inbox, structure…)
   * starts empty, so the next person to sign in never sees the previous account's data.
   * Inside a partner iframe we never send people to the normal /login page (that would mix sessions).
   */
  let loggingOut = false
  async function logout(redirect?: string) {
    const wasEmbed = isEmbedSession()
    const target =
      redirect ??
      (wasEmbed ? '/embed?ended=1' : isSuperAdminTab() ? '/super-admin' : undefined)
    if (!wasEmbed && !target?.startsWith('/embed')) {
      // Several requests can be rejected at once; only the first starts the sign-out.
      if (loggingOut) return
      loggingOut = true
      showLoader('signout')
    }
    clearSession()
    await clearPwaApiCaches()
    if (wasEmbed || target?.startsWith('/embed')) {
      window.location.replace(target?.startsWith('/embed') ? target : '/embed?ended=1')
      return
    }
    const query = target && target !== '/' ? `?redirect=${encodeURIComponent(target)}` : ''
    // Let the sign-out screen be seen for a beat before the page reloads onto the sign-in page.
    await new Promise((resolve) => setTimeout(resolve, 800))
    window.location.replace(`/login${query}`)
  }

  /**
   * Restores the session from a stored token on app start. Only a rejected token signs the person out; a server that is
   * restarting or a flaky network is retried, and the stored sign-in is kept either way.
   */
  async function restoreSession() {
    if (!token.value) return
    let state: SessionState | null = null
    for (const wait of [0, 1000, 2500, 5000]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
      try {
        state = await authApi.me()
        break
      } catch (error) {
        if (isAuthError(error)) return clearSession()
      }
    }
    if (!state) return
    try {
      // Sign-ins saved before the super admin had its own slot move there, freeing the normal slot for another account.
      if (state.user.isSuperAdmin && !isSuperAdminTab()) {
        localStorage.setItem(SUPER_ADMIN_TOKEN_KEY, token.value)
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        useTokenKey(SUPER_ADMIN_TOKEN_KEY)
      }
      applyState(state)
      connectRealtime()
      startEmbedSessionWatch()
    } catch {
      clearSession()
    }
  }

  const isAuthError = (error: unknown) => isAxiosError(error) && error.response?.status === 401

  const refreshSession = async () => applyState(await authApi.me())

  /**
   * Completes Google/Microsoft sign-in, or partner embed connect.
   * Embed writes only to sessionStorage so the normal Vector tab keeps its own user.
   */
  async function acceptOAuthToken(rawToken: string) {
    const embed = isEmbedSession()
    if (!embed) showLoader('signin')
    try {
      if (embed) markEmbedSession()
      else useTokenKey(TOKEN_STORAGE_KEY)
      token.value = rawToken
      setStoredToken(rawToken)
      applyState(await authApi.me())
      if (!embed) await rememberSignInLocation()
      if (!embed && user.value?.isSuperAdmin) {
        localStorage.setItem(SUPER_ADMIN_TOKEN_KEY, rawToken)
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        useTokenKey(SUPER_ADMIN_TOKEN_KEY)
        setStoredToken(rawToken)
      }
      connectRealtime()
      if (embed) startEmbedSessionWatch()
    } catch (error) {
      hideLoader({ immediately: true })
      throw error
    }
  }

  /** Records this device’s location on the session that just signed in. A declined reading does not undo the sign-in. */
  async function rememberSignInLocation() {
    try {
      await authApi.attachSessionLocation(await captureSignInLocation())
    } catch {
      /* The session stays open when the location cannot be saved. */
    }
  }

  /** Returns an MFA challenge when two-factor is on; otherwise applies the session. */
  async function login(payload: { email: string; password: string }): Promise<LoginResult> {
    const result = await authApi.login(payload)
    if (!isMfaChallenge(result)) {
      applySession(result)
      await rememberSignInLocation()
    }
    return result
  }
  const verifyMfaLogin = async (payload: { mfaToken: string; code?: string; recoveryCode?: string }) => {
    applySession(await authApi.verifyMfaLogin(payload))
    await rememberSignInLocation()
  }
  const register = async (payload: RegisterPayload) => {
    applySession(await authApi.register(payload))
    await rememberSignInLocation()
  }
  const resetPassword = async (payload: { token: string; password: string }) => {
    applySession(await authApi.resetPassword(payload))
    await rememberSignInLocation()
  }
  const acceptInvite = async (payload: { token: string; name: string; password: string }) => {
    applySession(await authApi.acceptInvite(payload))
    await rememberSignInLocation()
  }
  /** One-click invitation: signs in and returns the temporary password to show once. */
  async function acceptInviteQuick(inviteToken: string) {
    const { temporaryPassword, ...session } = await authApi.acceptInviteQuick(inviteToken)
    applySession(session)
    await rememberSignInLocation()
    return temporaryPassword
  }

  /**
   * Opens another organization. The page reloads at `path` so nothing from the previous organization
   * (projects, people, caches) carries over.
   */
  async function switchOrganization(organizationId: string, path = '/') {
    applyState(await organizationsApi.switchTo(organizationId))
    showLoader('switch')
    await clearPwaApiCaches()
    window.location.assign(path)
  }

  async function createOrganization(payload: { name: string; slug: string }) {
    applyState(await organizationsApi.create(payload))
    showLoader('switch', { title: 'Setting up your workspace', subtitle: 'Creating your organization…' })
    await clearPwaApiCaches()
    window.location.assign('/projects?welcome=1')
  }

  /** Keeps the current organization in sync after an admin renames it or changes its address. */
  function patchOrganization(settings: WorkspaceSettings & { id?: string }) {
    if (!organization.value || (settings.id && settings.id !== organization.value.id)) return
    const next = {
      ...organization.value,
      name: settings.name,
      slug: settings.slug ?? organization.value.slug,
      defaultMode: settings.defaultMode,
      logoUrl: settings.logoUrl !== undefined ? settings.logoUrl : organization.value.logoUrl,
      brandColor: settings.brandColor !== undefined ? settings.brandColor : organization.value.brandColor,
      brandBrightness:
        settings.brandBrightness !== undefined ? settings.brandBrightness : organization.value.brandBrightness,
      requireMfa: settings.requireMfa !== undefined ? settings.requireMfa : organization.value.requireMfa,
      sso: settings.sso !== undefined ? settings.sso : organization.value.sso,
      channelNotifications:
        settings.channelNotifications !== undefined
          ? settings.channelNotifications
          : organization.value.channelNotifications,
      retention: settings.retention !== undefined ? settings.retention : organization.value.retention,
      invitePolicy: settings.invitePolicy !== undefined ? settings.invitePolicy : organization.value.invitePolicy,
      capacity: settings.capacity !== undefined ? settings.capacity : organization.value.capacity,
      aiGrounding: settings.aiGrounding !== undefined ? settings.aiGrounding : organization.value.aiGrounding,
      peopleLabel: settings.peopleLabel !== undefined ? settings.peopleLabel : organization.value.peopleLabel,
      status: settings.status ?? organization.value.status,
      entitlements: settings.entitlements?.features
        ? settings.entitlements
        : organization.value.entitlements,
      rejectionReason: settings.rejectionReason !== undefined ? settings.rejectionReason : organization.value.rejectionReason,
    }
    organization.value = next
    organizations.value = organizations.value.map((item) => (item.id === next.id ? { ...item, ...next } : item))
    if (user.value) {
      user.value = {
        ...user.value,
        mfaSetupRequired: Boolean(next.requireMfa && !user.value.mfaEnabled),
      }
    }
  }

  /** Profile responses carry the role in the current organization; keep it whatever endpoint answered. */
  const withRole = (next: User) => ({
    ...next,
    workspaceRole: organization.value?.role ?? next.workspaceRole,
    isSuperAdmin: next.isSuperAdmin ?? user.value?.isSuperAdmin,
  })

  async function updateProfile(changes: ProfileChanges) {
    user.value = withRole(await authApi.updateProfile(changes))
  }

  async function uploadAvatar(image: Blob, fileName: string) {
    user.value = withRole(await authApi.uploadAvatar(image, fileName))
  }

  async function removeAvatar() {
    user.value = withRole(await authApi.removeAvatar())
  }

  async function uploadRingtone(file: File) {
    user.value = withRole(await authApi.uploadRingtone(file))
  }

  async function removeRingtone() {
    user.value = withRole(await authApi.removeRingtone())
  }

  /** Signs out every other browser; this one keeps working with the new token the server returns. */
  async function changePassword(payload: { currentPassword?: string; newPassword: string }) {
    const { token: next } = await authApi.changePassword(payload)
    token.value = next
    localStorage.setItem(currentTokenKey(), next)
    if (user.value) {
      user.value = {
        ...user.value,
        mustChangePassword: false,
        hasPassword: true,
        authProviders: {
          password: true,
          google: user.value.authProviders?.google ?? false,
          microsoft: user.value.authProviders?.microsoft ?? false,
          oidc: user.value.authProviders?.oidc ?? false,
        },
      }
    }
    connectRealtime()
  }

  async function revokeOtherSessions() {
    const { token: next } = await authApi.revokeOtherSessions()
    token.value = next
    localStorage.setItem(currentTokenKey(), next)
    connectRealtime()
  }

  /** The devices signed in to this account. An older sign-in is upgraded on the way, so it shows up in its own list. */
  async function listSessions() {
    const { sessions, token: upgraded } = await authApi.listSessions()
    if (upgraded) {
      token.value = upgraded
      localStorage.setItem(currentTokenKey(), upgraded)
      connectRealtime()
    }
    return sessions
  }

  return {
    token,
    user,
    organization,
    organizations,
    isAuthenticated,
    isOrganizationAdmin,
    canAccessWorkspaceAdmin,
    canCreateOrganization,
    isSuperAdmin,
    isOrganizationBlocked,
    hasFeature,
    hasPermission,
    restoreSession,
    refreshSession,
    acceptOAuthToken,
    login,
    verifyMfaLogin,
    register,
    resetPassword,
    acceptInvite,
    acceptInviteQuick,
    switchOrganization,
    createOrganization,
    patchOrganization,
    updateProfile,
    uploadAvatar,
    removeAvatar,
    uploadRingtone,
    removeRingtone,
    changePassword,
    revokeOtherSessions,
    listSessions,
    logout,
  }
})
