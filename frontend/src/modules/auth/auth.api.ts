import { http } from '@/lib/http'
import type { OrganizationSummary, User, UserPreferences, WorkspaceSettings } from '@/types/models'
import type { SignInLocation } from './sign-in-location'

/** The signed-in person, the organization they are working in and every organization they can switch to. */
export interface SessionState {
  user: User
  organization: OrganizationSummary | null
  organizations: OrganizationSummary[]
}

export interface Session extends SessionState {
  token: string
}

/** Password accepted; authenticator or recovery code still required. */
export interface MfaChallenge {
  mfaRequired: true
  mfaToken: string
}

export type LoginResult = Session | MfaChallenge

export const isMfaChallenge = (result: LoginResult): result is MfaChallenge => 'mfaRequired' in result && result.mfaRequired === true

export interface RegisterPayload {
  name: string
  email: string
  password: string
  organizationName: string
  organizationSlug: string
  location?: SignInLocation
}

export interface SlugCheck {
  slug: string
  available: boolean
  suggestion: string | null
  reason: string | null
}

export interface ProfileChanges {
  name?: string
  title?: string | null
  about?: string | null
  location?: string | null
  phone?: string | null
  skills?: string[]
  timezone?: string
  avatarColor?: string
  preferences?: Partial<UserPreferences>
}

export const authApi = {
  oauthProviders: () =>
    http.get<{ google: boolean; microsoft: boolean; oidc: boolean }>('/auth/oauth/providers').then((r) => r.data),
  startOAuth: (
    provider: 'google' | 'microsoft' | 'oidc',
    options?: { redirect?: string; organizationSlug?: string; microsoftTenant?: string | null },
  ) =>
    http
      .get<{ url: string }>(`/auth/oauth/${provider}/start`, {
        params: {
          ...(options?.redirect ? { redirect: options.redirect } : {}),
          ...(options?.organizationSlug ? { organizationSlug: options.organizationSlug } : {}),
          ...(options?.microsoftTenant ? { microsoftTenant: options.microsoftTenant } : {}),
        },
      })
      .then((r) => r.data),
  login: (payload: { email: string; password: string; location?: SignInLocation }) =>
    http.post<LoginResult>('/auth/login', payload).then((r) => r.data),
  verifyMfaLogin: (payload: { mfaToken: string; code?: string; recoveryCode?: string; location?: SignInLocation }) =>
    http.post<Session>('/auth/login/mfa', payload).then((r) => r.data),
  setupMfa: () => http.post<{ secret: string; otpauthUrl: string }>('/auth/me/mfa/setup').then((r) => r.data),
  confirmMfa: (code: string) => http.post<{ recoveryCodes: string[]; user: User }>('/auth/me/mfa/confirm', { code }).then((r) => r.data),
  disableMfa: (payload: { password: string; code?: string; recoveryCode?: string }) =>
    http.post<{ user: User }>('/auth/me/mfa/disable', payload).then((r) => r.data.user),
  regenerateMfaRecovery: (payload: { password: string; code: string }) =>
    http.post<{ recoveryCodes: string[] }>('/auth/me/mfa/recovery', payload).then((r) => r.data.recoveryCodes),
  register: (payload: RegisterPayload) => http.post<Session>('/auth/register', payload).then((r) => r.data),
  forgotPassword: (email: string) => http.post<{ message: string }>('/auth/forgot-password', { email }).then((r) => r.data),
  resetPassword: (payload: { token: string; password: string; location?: SignInLocation }) =>
    http.post<Session>('/auth/reset-password', payload).then((r) => r.data),
  acceptInvite: (payload: { token: string; name: string; password: string; location?: SignInLocation }) =>
    http.post<Session>('/auth/accept-invite', payload).then((r) => r.data),
  /** One click from the invitation email: the account is ready, with a temporary password shown once (and emailed). */
  acceptInviteQuick: (token: string, location?: SignInLocation) =>
    http.post<Session & { temporaryPassword: string }>('/auth/accept-invite/quick', { token, ...(location ? { location } : {}) }).then((r) => r.data),
  me: () => http.get<SessionState>('/auth/me').then((r) => r.data),
  updateProfile: (changes: ProfileChanges) => http.patch<{ user: User }>('/auth/me', changes).then((r) => r.data.user),
  uploadAvatar: (image: Blob, fileName: string) => {
    const form = new FormData()
    form.append('avatar', image, fileName)
    return http.post<{ user: User }>('/users/me/avatar', form).then((r) => r.data.user)
  },
  removeAvatar: () => http.delete<{ user: User }>('/users/me/avatar').then((r) => r.data.user),
  uploadRingtone: (file: File) => {
    const form = new FormData()
    form.append('ringtone', file, file.name)
    return http.post<{ user: User }>('/users/me/ringtone', form).then((r) => r.data.user)
  },
  removeRingtone: () => http.delete<{ user: User }>('/users/me/ringtone').then((r) => r.data.user),
  /** Signs out every other session; the returned token keeps this one signed in. */
  changePassword: (payload: { currentPassword?: string; newPassword: string }) => http.patch<{ token: string }>('/auth/me/password', payload).then((r) => r.data),
  revokeOtherSessions: () => http.post<{ token: string }>('/auth/me/sessions/revoke-others').then((r) => r.data),
  /** Signed-in devices. `token` is only present when an older sign-in was upgraded; use it from then on. */
  listSessions: () => http.get<{ sessions: SessionInfo[]; token?: string }>('/auth/me/sessions').then((r) => r.data),
  /** Saves this device’s location on the current session when sign-in could not send it (single sign-on). */
  attachSessionLocation: (location: SignInLocation) =>
    http.post<SessionInfo>('/auth/me/sessions/location', location).then((r) => r.data),
  /** Signs one other device out. */
  revokeSession: (sessionId: string) => http.delete(`/auth/me/sessions/${sessionId}`),
  listApiTokens: () => http.get<{ tokens: ApiTokenInfo[] }>('/auth/me/tokens').then((r) => r.data.tokens),
  createApiToken: (payload: { name: string; expiresInDays?: number | null }) =>
    http.post<ApiTokenInfo & { token: string }>('/auth/me/tokens', payload).then((r) => r.data),
  revokeApiToken: (tokenId: string) => http.delete(`/auth/me/tokens/${tokenId}`),
  /** Downloads a JSON portable copy of profile, authored content, uploads and related account data. */
  exportAccount: async () => {
    const response = await http.get<Blob>('/auth/me/export', { responseType: 'blob' })
    const url = URL.createObjectURL(response.data)
    Object.assign(document.createElement('a'), { href: url, download: 'vector-account-export.json' }).click()
    URL.revokeObjectURL(url)
  },
  /** Soft-deletes the account — password accounts send `password`; OAuth-only send `confirmEmail`. */
  deleteAccount: (payload: { password?: string; confirmEmail?: string }) => http.delete('/auth/me', { data: payload }),
}

/** One browser or device the account is signed in on. */
export interface SessionInfo {
  id: string
  /** e.g. "Chrome on Windows" */
  device: string
  browser: { name: string; version: string | null } | null
  os: { name: string; version: string | null } | null
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'unknown'
  userAgent: string | null
  /** The device's address on its own network (e.g. 192.168.1.23), or the internet address when it connects directly. */
  systemIp: string | null
  systemIpKind: 'loopback' | 'private' | 'public' | null
  /** The sign-in came from the same computer as the app server. */
  viaLoopback: boolean
  /** What the connection itself showed in that case (`::1`). */
  connectedVia: string | null
  /** The address the device reaches the internet from. */
  publicIp: string | null
  /** Approximate whereabouts of `publicIp`; `null` until looked up. */
  location: {
    label: string | null
    city: string | null
    region: string | null
    regionCode: string | null
    country: string | null
    countryCode: string | null
    continent: string | null
    postal: string | null
    latitude: number | null
    longitude: number | null
    timezone: string | null
    isp: string | null
    networkOrg: string | null
    asn: string | null
  } | null
  /** Browser location captured when this session signed in. */
  deviceLocation: {
    status: 'granted' | 'denied' | 'unavailable'
    label: string | null
    place: string | null
    street: string | null
    locality: string | null
    city: string | null
    region: string | null
    postal: string | null
    country: string | null
    countryCode: string | null
    latitude?: number
    longitude?: number
    accuracy: number | null
    capturedAt: string | null
  } | null
  method: 'password' | 'google' | 'microsoft' | 'oidc' | null
  createdAt: string
  lastActiveAt: string
  /** The device making this request. */
  current: boolean
}

export interface ApiTokenInfo {
  id: string
  name: string
  prefix: string
  lastUsedAt: string | null
  expiresAt: string | null
  createdAt: string
}

export const organizationsApi = {
  checkSlug: (slug: string) => http.get<SlugCheck>('/organizations/check-slug', { params: { slug } }).then((r) => r.data),
  publicInfo: (slug: string) =>
    http
      .get<{
        organization: Required<Pick<WorkspaceSettings, 'name' | 'slug' | 'defaultMode'>> & {
          brandColor?: string | null
          logoUrl?: string | null
          sso?: WorkspaceSettings['sso']
        }
      }>(`/organizations/by-slug/${slug}`)
      .then((r) => r.data.organization),
  create: (payload: { name: string; slug: string }) => http.post<SessionState>('/organizations', payload).then((r) => r.data),
  switchTo: (organizationId: string) => http.post<SessionState>(`/organizations/${organizationId}/switch`).then((r) => r.data),
}
