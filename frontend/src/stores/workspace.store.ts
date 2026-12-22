import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { PERSONAL_THEME_STORAGE_KEY, THEME_STORAGE_KEY, toThemePreference, useTheme } from '@/composables/useTheme'
import { applyBrand } from '@/lib/brand-theme'
import { bindSocketEvents } from '@/lib/socket-events'
import { workspaceApi } from '@/modules/admin/admin.api'
import { useAuthStore } from '@/modules/auth/auth.store'
import type { WorkspaceSettings } from '@/types/models'

const FALLBACK: WorkspaceSettings = { name: 'Vector', defaultMode: 'system' }

/**
 * Devices from before personal themes were tracked: a saved theme that differs from the organization's default was
 * picked by the person, so it stays theirs. Read before anything writes the new key.
 */
const legacyTheme = localStorage.getItem(PERSONAL_THEME_STORAGE_KEY) === null ? localStorage.getItem(THEME_STORAGE_KEY) : null

/** The current organization's name, address and default colour mode (Vector's own branding when signed out). */
export const useWorkspaceStore = defineStore('workspace', () => {
  const branding = ref<WorkspaceSettings>({ ...FALLBACK })
  const auth = useAuthStore()
  let isBound = false

  const settings = computed<WorkspaceSettings>(() =>
    auth.organization
      ? {
          name: auth.organization.name,
          slug: auth.organization.slug,
          defaultMode: auth.organization.defaultMode,
          logoUrl: auth.organization.logoUrl ?? null,
          brandColor: auth.organization.brandColor ?? null,
          brandBrightness: auth.organization.brandBrightness ?? null,
          requireMfa: Boolean(auth.organization.requireMfa),
          sso: auth.organization.sso,
          channelNotifications: auth.organization.channelNotifications,
          retention: auth.organization.retention,
          invitePolicy: auth.organization.invitePolicy,
          capacity: auth.organization.capacity,
          aiGrounding: auth.organization.aiGrounding,
          peopleLabel: auth.organization.peopleLabel,
          updatedAt: auth.organization.updatedAt,
        }
      : branding.value,
  )
  const isAdmin = computed(() => auth.isOrganizationAdmin)

  async function load() {
    try {
      branding.value = await workspaceApi.get()
    } catch {
      branding.value = { ...FALLBACK }
    }
  }

  /** Everyone who has not picked their own theme follows the organization's default, also when an admin changes it. */
  const theme = useTheme()
  let migrated = legacyTheme === null
  watch(
    () => auth.organization?.defaultMode,
    (defaultMode) => {
      if (!defaultMode) return
      if (!migrated) {
        theme.isPersonal.value = Boolean(legacyTheme) && legacyTheme !== toThemePreference(defaultMode)
        migrated = true
      }
      theme.applyOrganizationDefault(defaultMode)
    },
    { immediate: true },
  )

  /** Everyone sees the organization's theme colour; admin changes arrive live through `workspace:updated`. */
  watch(
    () => ({
      brandColor: auth.organization?.brandColor ?? null,
      brandBrightness: auth.organization?.brandBrightness ?? null,
    }),
    ({ brandColor, brandBrightness }) => applyBrand(brandColor, { brightness: brandBrightness }),
    { immediate: true },
  )

  async function update(changes: Partial<Omit<WorkspaceSettings, 'updatedAt'>>) {
    const current = settings.value as unknown as Record<string, unknown>
    const changed = Object.fromEntries(Object.entries(changes).filter(([key, value]) => current[key] !== value))
    if (!Object.keys(changed).length) return
    auth.patchOrganization(await workspaceApi.update(changed))
  }

  async function uploadLogo(image: Blob, fileName: string) {
    auth.patchOrganization(await workspaceApi.uploadLogo(image, fileName))
  }

  async function removeLogo() {
    auth.patchOrganization(await workspaceApi.removeLogo())
  }

  /** Admin changes reach every open browser of the organization's members instantly. */
  function bindRealtime() {
    if (isBound) return
    isBound = true
    bindSocketEvents({
      'workspace:updated': (next: WorkspaceSettings & { id?: string }) => auth.patchOrganization(next),
      // The organization was deleted: start again in another one (or on "create an organization").
      'workspace:removed': ({ id }: { id: string }) => {
        if (auth.organization?.id === id) window.location.assign('/')
        else auth.organizations = auth.organizations.filter((item) => item.id !== id)
      },
    })
  }

  return { settings, isAdmin, load, update, uploadLogo, removeLogo, bindRealtime }
})
