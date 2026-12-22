<script setup lang="ts">
import {
  AlertTriangle,
  Building2,
  Clock,
  Copy,
  Database,
  Download,
  Image,
  Mail,
  Monitor,
  Moon,
  Palette,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
} from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import FormField from '@/components/common/FormField.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SelectField, type SelectFieldOption } from '@/components/forms'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useTheme } from '@/composables/useTheme'
import { getErrorMessage, getFieldErrors } from '@/lib/http'
import { DEFAULT_PEOPLE_LABEL, PEOPLE_LABEL_PRESETS, normalizePeopleLabel } from '@/lib/people-label'
import { useAuthStore } from '@/modules/auth/auth.store'
import OrganizationFields from '@/modules/auth/components/OrganizationFields.vue'
import { organizationUrl } from '@/modules/auth/organization-slug'
import { useWorkspaceStore } from '@/stores/workspace.store'
import type {
  ColorMode,
  OrganizationAiGrounding,
  OrganizationInvitePolicy,
  OrganizationRetention,
  WorkspaceSettings,
} from '@/types/models'
import { type BackupImportPreview, workspaceApi } from '../admin.api'
import OrganizationLogoField from './OrganizationLogoField.vue'
import OrganizationThemeField from './OrganizationThemeField.vue'

const workspace = useWorkspaceStore()
const auth = useAuthStore()
const theme = useTheme()
const PERSONAL_LABEL = { light: 'Light', dim: 'Dim', dark: 'Dark', auto: 'System' } as const

const RETENTION_DEFAULTS: OrganizationRetention = {
  auditLogDays: 0,
  activityDays: 0,
  notificationDays: 0,
  transcriptDays: 0,
  recordingDays: 0,
}

const INVITE_DEFAULTS: OrganizationInvitePolicy = { restrictDomains: false, allowedDomains: [] }

const RETENTION_FIELDS: { key: keyof OrganizationRetention; label: string; hint: string }[] = [
  { key: 'auditLogDays', label: 'Audit & sign-in log', hint: 'Admin Activity tab history' },
  { key: 'activityDays', label: 'Task activity', hint: 'Issue and project activity feed' },
  { key: 'notificationDays', label: 'Notifications', hint: 'Inbox items tied to this organization’s projects' },
  { key: 'transcriptDays', label: 'Meeting transcripts', hint: 'Spoken lines and transcript search' },
  { key: 'recordingDays', label: 'Meeting recordings', hint: 'Stored call recordings and files' },
]

const form = ref({ name: workspace.settings.name, slug: workspace.settings.slug ?? '' })
const PEOPLE_LABEL_OPTIONS: SelectFieldOption[] = [
  ...PEOPLE_LABEL_PRESETS.map((label) => ({ value: label, label })),
  { value: 'custom', label: 'Custom name' },
]
const currentPeopleLabel = computed(() => normalizePeopleLabel(workspace.settings.peopleLabel))
const peopleLabelChoice = ref(
  PEOPLE_LABEL_PRESETS.includes(currentPeopleLabel.value as (typeof PEOPLE_LABEL_PRESETS)[number])
    ? currentPeopleLabel.value
    : 'custom',
)
const customPeopleLabel = ref(
  peopleLabelChoice.value === 'custom' ? currentPeopleLabel.value : '',
)
const isSavingPeopleLabel = ref(false)
const retentionForm = ref<OrganizationRetention>({
  ...RETENTION_DEFAULTS,
  ...(workspace.settings.retention ?? {}),
})
const inviteForm = ref({
  restrictDomains: Boolean(workspace.settings.invitePolicy?.restrictDomains),
  domainsText: (workspace.settings.invitePolicy?.allowedDomains ?? []).join(', '),
})
const aiForm = ref<OrganizationAiGrounding>({
  instructions: workspace.settings.aiGrounding?.instructions ?? '',
})
const slugAvailable = ref(true)
const fieldErrors = ref<Record<string, string>>({})
const isSaving = ref(false)
const isSavingRetention = ref(false)
const isSavingInvite = ref(false)
const isSavingAi = ref(false)

watch(
  () => [workspace.settings.name, workspace.settings.slug] as const,
  ([name, slug]) => (form.value = { name, slug: slug ?? '' }),
)

watch(currentPeopleLabel, (label) => {
  if (PEOPLE_LABEL_PRESETS.includes(label as (typeof PEOPLE_LABEL_PRESETS)[number])) {
    peopleLabelChoice.value = label
    customPeopleLabel.value = ''
  } else {
    peopleLabelChoice.value = 'custom'
    customPeopleLabel.value = label
  }
})

watch(
  () => workspace.settings.retention,
  (value) => {
    retentionForm.value = { ...RETENTION_DEFAULTS, ...(value ?? {}) }
  },
  { deep: true },
)

watch(
  () => workspace.settings.invitePolicy,
  (value) => {
    inviteForm.value = {
      restrictDomains: Boolean(value?.restrictDomains),
      domainsText: (value?.allowedDomains ?? []).join(', '),
    }
  },
  { deep: true },
)

watch(
  () => workspace.settings.aiGrounding,
  (value) => {
    aiForm.value = { instructions: value?.instructions ?? '' }
  },
  { deep: true },
)

const parsedInviteDomains = computed(() =>
  [
    ...new Set(
      inviteForm.value.domainsText
        .split(/[\s,;]+/)
        .map((item) => item.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean),
    ),
  ].slice(0, 25),
)

const isDirty = computed(() => form.value.name.trim() !== workspace.settings.name || form.value.slug !== workspace.settings.slug)
const isRetentionDirty = computed(() => {
  const current = { ...RETENTION_DEFAULTS, ...(workspace.settings.retention ?? {}) }
  return RETENTION_FIELDS.some(({ key }) => Number(retentionForm.value[key] || 0) !== Number(current[key] || 0))
})
const isAiDirty = computed(
  () => (aiForm.value.instructions ?? '').trim() !== (workspace.settings.aiGrounding?.instructions ?? '').trim(),
)
const showAiGrounding = computed(() => auth.hasFeature('aiAssistant'))

const isInviteDirty = computed(() => {
  const current = { ...INVITE_DEFAULTS, ...(workspace.settings.invitePolicy ?? {}) }
  return (
    inviteForm.value.restrictDomains !== current.restrictDomains ||
    parsedInviteDomains.value.join(',') !== current.allowedDomains.join(',')
  )
})

async function saveRetention() {
  isSavingRetention.value = true
  try {
    const retention = Object.fromEntries(
      RETENTION_FIELDS.map(({ key }) => [key, Math.max(0, Math.min(3650, Math.floor(Number(retentionForm.value[key]) || 0)))]),
    ) as unknown as OrganizationRetention
    await workspace.update({ retention })
    retentionForm.value = { ...retention }
    toast.success('Data retention saved', { description: 'A nightly job removes older data. 0 keeps everything.' })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isSavingRetention.value = false
  }
}

async function saveAiGrounding() {
  isSavingAi.value = true
  try {
    const aiGrounding = { instructions: aiForm.value.instructions.trim().slice(0, 4000) }
    await workspace.update({ aiGrounding })
    aiForm.value = { ...aiGrounding }
    toast.success('AI instructions saved', {
      description: 'Writing assist, chat answers and wiki AI will use these when OpenAI is enabled.',
    })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isSavingAi.value = false
  }
}

async function saveInvitePolicy() {
  isSavingInvite.value = true
  fieldErrors.value = {}
  try {
    const invitePolicy: OrganizationInvitePolicy = {
      restrictDomains: inviteForm.value.restrictDomains,
      allowedDomains: parsedInviteDomains.value,
    }
    await workspace.update({ invitePolicy })
    inviteForm.value = {
      restrictDomains: invitePolicy.restrictDomains,
      domainsText: invitePolicy.allowedDomains.join(', '),
    }
    toast.success(
      invitePolicy.restrictDomains ? 'Invitation domains limited' : 'Invitation domain limit off',
      {
        description: invitePolicy.restrictDomains
          ? `Only ${invitePolicy.allowedDomains.join(', ')} can be invited.`
          : 'Anyone with an email can be invited (subject to your plan).',
      },
    )
  } catch (error) {
    fieldErrors.value = getFieldErrors(error)
    toast.error(getErrorMessage(error))
  } finally {
    isSavingInvite.value = false
  }
}
const isExporting = ref(false)
const isImporting = ref(false)
const isPreviewing = ref(false)
const isImportOpen = ref(false)
const importFile = ref<File | null>(null)
const importPreview = ref<BackupImportPreview | null>(null)
const importInput = ref<HTMLInputElement | null>(null)

async function exportBackup() {
  isExporting.value = true
  try {
    await workspaceApi.exportBackup(workspace.settings.slug)
    toast.success('Backup downloaded', {
      description: 'JSON includes projects and tasks. Copy the server upload folder separately for file binaries.',
    })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isExporting.value = false
  }
}

async function pickImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  if (!file) return
  importFile.value = file
  importPreview.value = null
  isPreviewing.value = true
  isImportOpen.value = true
  try {
    importPreview.value = await workspaceApi.previewBackupImport(file)
  } catch (error) {
    isImportOpen.value = false
    importFile.value = null
    toast.error(getErrorMessage(error))
  } finally {
    isPreviewing.value = false
  }
}

function closeImport() {
  if (isImporting.value) return
  isImportOpen.value = false
  importFile.value = null
  importPreview.value = null
}

async function confirmImport() {
  if (!importFile.value) return
  isImporting.value = true
  try {
    const result = await workspaceApi.importBackup(importFile.value)
    closeImport()
    const keyNote = result.remappedKeys.length
      ? ` Keys remapped: ${result.remappedKeys.map((row) => `${row.from}→${row.to}`).join(', ')}.`
      : ''
    const attachmentNote = [
      result.attachmentsRestored > 0 ? `${result.attachmentsRestored} file(s) restored` : null,
      result.skipped.attachments > 0 ? `${result.skipped.attachments} attachment(s) skipped (no embedded bytes)` : null,
    ]
      .filter(Boolean)
      .join(' · ')
    toast.success(`Imported ${result.projectsCreated} project(s), ${result.issuesCreated} task(s).${keyNote}`, {
      description: attachmentNote || undefined,
    })
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isImporting.value = false
  }
}

const MODES: Array<{ value: ColorMode; label: string; description: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', description: 'Bright and clean', icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Easy on the eyes', icon: Moon },
  { value: 'system', label: 'System', description: 'Follow each device', icon: Monitor },
]

async function savePeopleLabel(next: string) {
  const peopleLabel = normalizePeopleLabel(next)
  if (peopleLabel === currentPeopleLabel.value) return
  isSavingPeopleLabel.value = true
  fieldErrors.value = {}
  try {
    await workspace.update({ peopleLabel })
    toast.success(`Directory name set to ${peopleLabel}`)
  } catch (error) {
    fieldErrors.value = getFieldErrors(error)
    if (!Object.keys(fieldErrors.value).length) toast.error(getErrorMessage(error))
  } finally {
    isSavingPeopleLabel.value = false
  }
}

async function onPeopleLabelChoice(value: string | null | undefined) {
  const choice = value || DEFAULT_PEOPLE_LABEL
  peopleLabelChoice.value = choice
  if (choice !== 'custom') await savePeopleLabel(choice)
}

async function save(changes: Partial<Omit<WorkspaceSettings, 'updatedAt'>>, message: string) {
  isSaving.value = true
  fieldErrors.value = {}
  try {
    await workspace.update(changes)
    toast.success(message)
  } catch (error) {
    fieldErrors.value = getFieldErrors(error)
    if (!Object.keys(fieldErrors.value).length) toast.error(getErrorMessage(error))
  } finally {
    isSaving.value = false
  }
}

async function copyLink() {
  if (!workspace.settings.slug) return
  await navigator.clipboard.writeText(organizationUrl(workspace.settings.slug))
  toast.success('Organization link copied')
}

// --- Danger zone ---------------------------------------------------------------
const isDeleteOpen = ref(false)
const confirmName = ref('')
const isDeleting = ref(false)

async function deleteOrganization() {
  isDeleting.value = true
  try {
    await workspaceApi.remove(confirmName.value)
    const next = auth.organizations.find((organization) => organization.id !== auth.organization?.id)
    toast.success(`${workspace.settings.name} was deleted`)
    if (next) await auth.switchOrganization(next.id)
    else {
      await auth.refreshSession()
      window.location.assign('/organizations/new')
    }
  } catch (error) {
    toast.error(getErrorMessage(error))
    isDeleting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Hero summary banner -->
    <section
      class="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-primary/[0.07] via-card to-card p-5 shadow-xs"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-start gap-3.5">
          <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <Building2 class="size-5" aria-hidden="true" />
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-base font-semibold tracking-tight">{{ workspace.settings.name }}</h2>
              <span class="rounded-full bg-muted px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                /{{ workspace.settings.slug }}
              </span>
            </div>
            <p class="max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Manage your organization’s identity, branding, security policies, data retention, and backups.
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" class="shrink-0 gap-1.5 rounded-xl pointer-coarse:h-10" @click="copyLink">
          <Copy class="size-3.5" aria-hidden="true" /> Copy workspace link
        </Button>
      </div>
    </section>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <Building2 class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Name and address</CardTitle>
            <CardDescription class="text-xs">
              <span class="sm:hidden">Name in the sidebar and emails; address is the link your team opens.</span>
              <span class="max-sm:hidden">The name appears in the sidebar and emails. The address is the link your team uses to open this organization.</span>
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form class="space-y-4" @submit.prevent="save({ name: form.name.trim(), slug: form.slug }, 'Organization updated')">
          <OrganizationFields
            v-model:name="form.name"
            v-model:slug="form.slug"
            v-model:available="slugAvailable"
            :errors="fieldErrors"
            :current-slug="workspace.settings.slug"
          />
          <div
            class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
            :class="isDirty && 'rounded-lg border border-primary/30 bg-primary/5 p-2.5'"
          >
            <Button type="submit" class="max-sm:w-full" :loading="isSaving" :disabled="!isDirty || form.name.trim().length < 2 || !slugAvailable">Save</Button>
            <span v-if="isDirty" class="text-xs font-medium text-primary">Unsaved changes</span>
            <Button type="button" variant="ghost" class="max-sm:w-full" :disabled="!workspace.settings.slug" @click="copyLink"><Copy /> Copy link</Button>
            <span v-if="form.slug !== workspace.settings.slug" class="text-xs text-muted-foreground">Old links that use the previous address stop working.</span>
          </div>
        </form>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Users class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">What you call people</CardTitle>
            <CardDescription class="text-xs">
              This name appears in the sidebar and directory for everyone in {{ workspace.settings.name }}. For example, Employees.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="space-y-3">
        <FormField label="Directory name" for="people-label" :error="fieldErrors.peopleLabel">
          <SelectField
            id="people-label"
            :model-value="peopleLabelChoice"
            :options="PEOPLE_LABEL_OPTIONS"
            aria-label="Directory name"
            @update:model-value="onPeopleLabelChoice"
          />
        </FormField>
        <form
          v-if="peopleLabelChoice === 'custom'"
          class="flex flex-col gap-2 sm:flex-row sm:items-end"
          @submit.prevent="savePeopleLabel(customPeopleLabel)"
        >
          <FormField class="min-w-0 flex-1" label="Custom name" for="people-label-custom" hint="Up to 24 characters.">
            <Input id="people-label-custom" v-model="customPeopleLabel" maxlength="24" placeholder="Employees" />
          </FormField>
          <Button type="submit" :loading="isSavingPeopleLabel" :disabled="!customPeopleLabel.trim()">Save</Button>
        </form>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Shield class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Security</CardTitle>
            <CardDescription class="text-xs">Require every member to turn on two-factor authentication before they can use {{ workspace.settings.name }}.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <label class="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border/70 px-3.5 py-3">
          <span class="min-w-0">
            <span class="block text-sm font-medium">Require two-factor authentication</span>
            <span class="mt-0.5 block text-xs text-muted-foreground">
              Members without MFA are sent to Account settings → Security until they enable it. Admins can still turn this off.
            </span>
          </span>
          <Switch
            class="mt-0.5"
            :model-value="Boolean(workspace.settings.requireMfa)"
            :disabled="isSaving"
            @update:model-value="(value: boolean) => save({ requireMfa: value }, value ? 'Two-factor authentication required' : 'Two-factor requirement turned off')"
          />
        </label>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Image class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Organization logo</CardTitle>
            <CardDescription class="text-xs">Shown in the sidebar and the organization switcher for everyone in {{ workspace.settings.name }}.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <OrganizationLogoField />
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <Palette class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Workspace brand colour</CardTitle>
            <CardDescription class="text-xs">
              Buttons, links and highlights use this colour for everyone in
              {{ workspace.settings.name }}. Pick a popular brand palette (Google, Instagram, Amazon…) or a Studio theme — sidebar tint stays soft unless you raise brightness.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <OrganizationThemeField />
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Sun class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Default colour mode</CardTitle>
        <CardDescription>
          Everyone in {{ workspace.settings.name }} sees this, and it changes right away for them. People who pick light, dark or system for themselves in
          Settings keep their own choice.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="space-y-3">
        <div
          v-if="theme.isPersonal.value"
          class="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3 py-3 text-sm text-amber-800 sm:flex-row sm:items-center dark:text-warning"
        >
          <p class="min-w-0 flex-1 leading-relaxed">
            You picked <strong>{{ PERSONAL_LABEL[theme.preference.value] }}</strong> for yourself in Settings, so this default does not change what you see.
          </p>
          <Button
            variant="outline"
            size="sm"
            class="w-full shrink-0 sm:w-auto"
            @click="theme.followOrganization(workspace.settings.defaultMode)"
          >
            Follow the organization default
          </Button>
        </div>
        <div class="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Default colour mode">
          <button
            v-for="mode in MODES"
            :key="mode.value"
            type="button"
            role="radio"
            :aria-checked="workspace.settings.defaultMode === mode.value"
            class="flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all"
            :class="
              workspace.settings.defaultMode === mode.value
                ? 'border-primary bg-primary/5 ring-4 ring-primary/10'
                : 'border-border/70 hover:border-primary/30 hover:bg-accent/40'
            "
            @click="save({ defaultMode: mode.value }, `Default mode set to ${mode.label.toLowerCase()}`)"
          >
            <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><component :is="mode.icon" class="size-4" /></span>
            <span class="min-w-0">
              <span class="block text-sm font-medium">{{ mode.label }}</span>
              <span class="block text-xs text-muted-foreground">{{ mode.description }}</span>
            </span>
          </button>
        </div>
      </CardContent>
    </Card>

    <Card v-if="showAiGrounding" class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Sparkles class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">AI grounding</CardTitle>
        <CardDescription>
          Tell Vector’s AI how {{ workspace.settings.name }} writes and what product facts it should prefer. Used by writing assist,
          chat answers and wiki generation. It also pulls a few matching wiki pages and tasks when helpful — no vector database required.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="rounded-xl border border-border/60 bg-muted/15 p-3.5">
          <FormField label="Custom instructions" for="ai-instructions" optional>
            <Textarea
              id="ai-instructions"
              v-model="aiForm.instructions"
              rows="5"
              maxlength="4000"
              class="rounded-xl bg-background"
              placeholder="Example: Prefer short sentences. Our product is Vector. Never invent customer names. Use British spelling."
              :disabled="isSavingAi"
            />
          </FormField>
          <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>Leave blank to use default AI behaviour.</span>
            <span class="rounded-full bg-muted px-2 py-0.5 font-mono tabular-nums">{{ aiForm.instructions.length }} / 4000</span>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span v-if="isAiDirty" class="text-xs font-medium text-primary">Unsaved changes</span>
          <span v-else />
          <Button type="button" variant="brand" class="rounded-xl max-sm:w-full" :loading="isSavingAi" :disabled="!isAiDirty" @click="saveAiGrounding">
            Save AI instructions
          </Button>
        </div>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Mail class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Invitation domains</CardTitle>
        <CardDescription>
          Limit who can be invited into {{ workspace.settings.name }} by email domain (for example
          <code class="text-xs">company.com</code>). Applies to {{ currentPeopleLabel.toLowerCase() }} invites and to project invites that bring someone new into the organization.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="space-y-4">
        <label
          :class="[
            'flex cursor-pointer items-start justify-between gap-4 rounded-xl border px-4 py-3.5 transition-colors',
            inviteForm.restrictDomains ? 'border-primary/35 bg-primary/[0.04]' : 'border-border/70 bg-muted/15',
          ]"
        >
          <span class="min-w-0">
            <span class="block text-sm font-medium">Restrict invites to listed domains</span>
            <span class="mt-0.5 block text-xs text-muted-foreground">
              People already in the organization can still be added to projects. Turning this on requires at least one domain.
            </span>
          </span>
          <Switch
            class="mt-0.5"
            :model-value="inviteForm.restrictDomains"
            :disabled="isSavingInvite"
            @update:model-value="(value: boolean) => (inviteForm.restrictDomains = value)"
          />
        </label>
        <div class="space-y-2 rounded-xl border border-border/60 bg-muted/15 p-3.5">
          <FormField label="Allowed domains" for="invite-domains" :error="fieldErrors['invitePolicy.allowedDomains']">
            <Input
              id="invite-domains"
              v-model="inviteForm.domainsText"
              class="rounded-xl bg-background"
              placeholder="company.com, partner.org"
              :disabled="isSavingInvite"
            />
            <p class="mt-1 text-[11px] text-muted-foreground">Comma-separated. Example: acme.com, acme.co.uk</p>
          </FormField>
          <div v-if="parsedInviteDomains.length" class="flex flex-wrap gap-1.5 pt-1">
            <span
              v-for="domain in parsedInviteDomains"
              :key="domain"
              class="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-sky-700 dark:text-sky-300"
            >
              @{{ domain }}
            </span>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span v-if="isInviteDirty" class="text-xs font-medium text-primary">Unsaved changes</span>
          <span v-else />
          <Button type="button" variant="brand" class="rounded-xl max-sm:w-full" :loading="isSavingInvite" :disabled="!isInviteDirty" @click="saveInvitePolicy">
            Save invitation policy
          </Button>
        </div>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Clock class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Data retention</CardTitle>
        <CardDescription>
          How long {{ workspace.settings.name }} keeps audit logs, activity, notifications, transcripts and recordings. Use
          <strong>0</strong> to keep forever. A nightly job deletes anything older.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <div
            v-for="field in RETENTION_FIELDS"
            :key="field.key"
            class="flex flex-col justify-between gap-2.5 rounded-xl border border-border/60 bg-muted/15 p-3.5"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <label :for="`retention-${field.key}`" class="block text-xs font-semibold text-foreground">{{ field.label }}</label>
                <p class="mt-0.5 text-[11px] text-muted-foreground">{{ field.hint }}</p>
              </div>
              <span
                class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums"
                :class="
                  Number(retentionForm[field.key] || 0) === 0
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                "
              >
                {{ Number(retentionForm[field.key] || 0) === 0 ? 'Forever' : `${retentionForm[field.key]}d` }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <Input
                :id="`retention-${field.key}`"
                v-model.number="retentionForm[field.key]"
                type="number"
                min="0"
                max="3650"
                class="h-8 max-w-[7rem] rounded-lg bg-background tabular-nums"
                :disabled="isSavingRetention"
              />
              <span class="text-xs text-muted-foreground">days (0 = keep forever)</span>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span v-if="isRetentionDirty" class="text-xs font-medium text-primary">Unsaved changes</span>
          <span v-else />
          <Button type="button" variant="brand" class="rounded-xl max-sm:w-full" :loading="isSavingRetention" :disabled="!isRetentionDirty" @click="saveRetention">
            Save retention policy
          </Button>
        </div>
      </CardContent>
    </Card>

    <Card class="rounded-2xl border-border/70 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Database class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold">Backup &amp; restore</CardTitle>
        <CardDescription>
          Download a JSON backup of {{ workspace.settings.name }}: people, departments, projects, tasks, comments, links, automations and
          attachment files (embedded when under size limits). Restore merges into this organization — it creates new projects (keys get a
          suffix if taken), matches people by email, and restores embedded files. It never creates login accounts or copies Stripe billing.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button variant="outline" class="max-sm:w-full" :loading="isExporting" @click="exportBackup">
          <Download /> Download backup
        </Button>
        <Button variant="outline" class="max-sm:w-full" :disabled="isImporting" @click="importInput?.click()">
          <Upload /> Restore from backup
        </Button>
        <input ref="importInput" type="file" accept="application/json,.json" class="hidden" @change="pickImportFile" />
      </CardContent>
    </Card>

    <Dialog :open="isImportOpen" @update:open="(open) => (open ? (isImportOpen = true) : closeImport())">
      <DialogContent class="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Restore backup?</DialogTitle>
          <DialogDescription>
            Merge into {{ workspace.settings.name }} — creates new projects and tasks, and restores embedded attachment files. Does not
            replace existing data, create login accounts, or copy Stripe billing.
            <span v-if="importFile" class="mt-2 block font-mono text-xs text-foreground">{{ importFile.name }}</span>
          </DialogDescription>
        </DialogHeader>

        <div v-if="isPreviewing" class="py-8 text-center text-sm text-muted-foreground">Checking backup…</div>
        <div v-else-if="importPreview" class="space-y-3 text-sm">
          <dl class="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
            <div>
              <dt class="text-xs text-muted-foreground">Projects</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.stats.projects }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Tasks</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.stats.issues }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Comments</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.stats.comments }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Departments</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.stats.departments }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Automations</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.stats.automations }}</dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Files</dt>
              <dd class="font-medium tabular-nums">
                {{ importPreview.stats.attachmentsEmbedded ?? 0 }}/{{ importPreview.stats.attachments }} embedded
              </dd>
            </div>
            <div>
              <dt class="text-xs text-muted-foreground">Plan after</dt>
              <dd class="font-medium tabular-nums">{{ importPreview.plan.projectsAfter }} projects ({{ importPreview.plan.name }})</dd>
            </div>
          </dl>
          <p v-if="importPreview.source.name || importPreview.source.slug" class="text-xs text-muted-foreground">
            Source:
            <span class="text-foreground">{{ importPreview.source.name || importPreview.source.slug }}</span>
            <template v-if="importPreview.source.exportedAt"> · exported {{ importPreview.source.exportedAt }}</template>
          </p>
          <ul v-if="importPreview.warnings.length" class="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
            <li v-for="(warning, index) in importPreview.warnings" :key="index">{{ warning }}</li>
          </ul>
          <p v-if="importPreview.skipped.unknownEmails.length" class="text-xs text-muted-foreground">
            Unknown emails (first {{ importPreview.skipped.unknownEmails.length }}):
            {{ importPreview.skipped.unknownEmails.join(', ') }}
          </p>
        </div>

        <DialogFooter class="gap-2 sm:gap-0">
          <Button type="button" variant="outline" :disabled="isImporting" @click="closeImport">Cancel</Button>
          <Button type="button" :loading="isImporting" :disabled="isPreviewing || !importPreview" @click="confirmImport">
            Restore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Card class="rounded-2xl border-destructive/30 shadow-xs">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle class="size-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle class="text-sm font-semibold text-destructive">Delete organization</CardTitle>
        <CardDescription>
          Permanently deletes {{ workspace.settings.name }} with all of its projects, tasks, chat and reports. People keep their accounts and any other
          organizations.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Button variant="destructive" class="max-sm:w-full" @click="isDeleteOpen = true"><Trash2 /> Delete organization</Button>
      </CardContent>
    </Card>

    <Dialog v-model:open="isDeleteOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {{ workspace.settings.name }}?</DialogTitle>
          <DialogDescription>This cannot be undone. Every project and all work in this organization will be removed for everyone.</DialogDescription>
        </DialogHeader>
        <form id="delete-organization" class="space-y-3" @submit.prevent="deleteOrganization">
          <FormField :label="`Type “${workspace.settings.name}” to confirm`" for="confirm-organization-name">
            <Input id="confirm-organization-name" v-model="confirmName" autocomplete="off" />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="ghost" @click="isDeleteOpen = false">Cancel</Button>
          <Button type="submit" form="delete-organization" variant="destructive" :loading="isDeleting" :disabled="confirmName.trim() !== workspace.settings.name">
            Delete forever
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
