<script setup lang="ts">
import { KeyRound, Plus, Shield, Sparkles, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label as FormLabel } from '@/components/ui/label'
import { useConfirm } from '@/composables/useConfirm'
import { getErrorMessage } from '@/lib/http'
import { normalizePeopleLabel } from '@/lib/people-label'
import { useAuthStore } from '@/modules/auth/auth.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import type { OrganizationRole, OrgPermission } from '@/types/models'
import { workspaceApi } from '../admin.api'

const auth = useAuthStore()
const workspace = useWorkspaceStore()
const confirm = useConfirm()
const peopleLabel = computed(() => normalizePeopleLabel(workspace.settings.peopleLabel))
const canUse = computed(() => auth.hasFeature('customRoles'))
const canEdit = computed(() => canUse.value && auth.hasPermission('workspace.roles'))

const catalog = ref<Array<{ key: OrgPermission; label: string; description: string }>>([])
const roles = ref<OrganizationRole[]>([])
const name = ref('')
const description = ref('')
const selected = ref<OrgPermission[]>([])
const isSaving = ref(false)

async function load() {
  try {
    const [permissionList, roleList] = await Promise.all([workspaceApi.rolePermissions(), workspaceApi.roles()])
    catalog.value = permissionList
    roles.value = roleList
  } catch (error) {
    toast.error(getErrorMessage(error))
  }
}

onMounted(load)

function togglePermission(key: OrgPermission, on: boolean) {
  selected.value = on ? [...new Set([...selected.value, key])] : selected.value.filter((item) => item !== key)
}

async function create() {
  if (!name.value.trim() || !selected.value.length) return
  isSaving.value = true
  try {
    await workspaceApi.createRole({
      name: name.value.trim(),
      description: description.value.trim() || null,
      permissions: selected.value,
    })
    name.value = ''
    description.value = ''
    selected.value = []
    await load()
    toast.success('Role created')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isSaving.value = false
  }
}

async function toggleRolePermission(role: OrganizationRole, key: OrgPermission, on: boolean) {
  if (!canEdit.value) return
  const permissions = on
    ? [...new Set([...role.permissions, key])]
    : role.permissions.filter((item) => item !== key)
  if (!permissions.length) {
    toast.error('A role needs at least one permission')
    return
  }
  try {
    await workspaceApi.updateRole(role.id, { permissions })
    await load()
  } catch (error) {
    toast.error(getErrorMessage(error))
  }
}

function formatAssigneeNames(names: string[]) {
  if (!names.length) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  if (names.length <= 4) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const shown = names.slice(0, 3)
  return `${shown.join(', ')} and ${names.length - shown.length} others`
}

async function remove(role: OrganizationRole) {
  try {
    const members = await workspaceApi.members()
    const assignees = members.filter((member) => member.customRoleId === role.id)
    if (assignees.length) {
      const who = formatAssigneeNames(assignees.map((member) => member.name))
      await confirm({
        title: `“${role.name}” is in use`,
        description:
          assignees.length === 1
            ? `${who} currently has this role. Open ${peopleLabel.value}, pick a different role for them (or “No custom role”), then you can delete “${role.name}”.`
            : `${who} currently have this role (${assignees.length} ${peopleLabel.value.toLowerCase()}). Open ${peopleLabel.value}, give each of them a different role (or “No custom role”), then you can delete “${role.name}”.`,
        confirmLabel: 'Got it',
        cancelLabel: 'Close',
      })
      return
    }
  } catch {
    // Fall through to delete — the API returns the same detail if anyone is still assigned.
  }

  if (
    !(await confirm({
      title: `Delete role “${role.name}”?`,
      description: 'This role is not assigned to anyone. You can delete it safely.',
      confirmLabel: 'Delete',
      destructive: true,
    }))
  ) {
    return
  }
  try {
    await workspaceApi.removeRole(role.id)
    await load()
    toast.success('Role deleted')
  } catch (error) {
    toast.error(getErrorMessage(error))
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Hero banner -->
    <section
      class="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-primary/[0.07] via-card to-card p-5 shadow-xs"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-start gap-3.5">
          <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <KeyRound class="size-5" aria-hidden="true" />
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-base font-semibold tracking-tight">Custom roles</h2>
              <Badge v-if="canUse" variant="secondary" class="gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums">
                <Sparkles class="size-3" aria-hidden="true" />
                {{ roles.length }} {{ roles.length === 1 ? 'role' : 'roles' }}
              </Badge>
            </div>
            <p class="max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Delegate workspace responsibilities — HR, people, billing, departments — without making someone a full Organization Admin.
            </p>
          </div>
        </div>
      </div>
    </section>

    <EmptyState
      v-if="!canUse"
      title="Pro feature"
      description="Custom roles are included on Pro and Enterprise. Ask an organization admin to upgrade."
    />

    <template v-else>
      <!-- Existing roles -->
      <section aria-label="Configured custom roles" class="space-y-3.5">
        <div
          v-for="role in roles"
          :key="role.id"
          class="rounded-2xl border border-border/70 bg-card p-4 shadow-xs transition-shadow hover:shadow-sm"
        >
          <div class="mb-3.5 flex items-start justify-between gap-3 border-b border-border/50 pb-3">
            <div class="flex min-w-0 items-start gap-3">
              <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <Shield class="size-4" aria-hidden="true" />
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="text-sm font-semibold tracking-tight">{{ role.name }}</p>
                  <Badge variant="outline" class="rounded-full px-2 py-0 text-[10px] font-medium tabular-nums">
                    {{ role.permissions.length }} {{ role.permissions.length === 1 ? 'permission' : 'permissions' }}
                  </Badge>
                  <span class="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{{ role.key }}</span>
                </div>
                <p v-if="role.description" class="mt-0.5 text-xs text-muted-foreground">{{ role.description }}</p>
              </div>
            </div>
            <Button
              v-if="canEdit"
              variant="ghost"
              size="icon-sm"
              class="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              :aria-label="`Delete ${role.name}`"
              @click="remove(role)"
            >
              <Trash2 class="size-4" />
            </Button>
          </div>

          <div class="grid gap-2 sm:grid-cols-2">
            <label
              v-for="item in catalog"
              :key="`${role.id}-${item.key}`"
              :class="[
                'flex items-start gap-2.5 rounded-xl border p-2.5 text-sm transition-colors',
                canEdit ? 'cursor-pointer' : 'cursor-default',
                role.permissions.includes(item.key)
                  ? 'border-primary/30 bg-primary/[0.04]'
                  : 'border-border/60 bg-background/50 hover:border-border',
              ]"
            >
              <Checkbox
                class="mt-0.5"
                :model-value="role.permissions.includes(item.key)"
                :disabled="!canEdit"
                @update:model-value="(value) => toggleRolePermission(role, item.key, value === true)"
              />
              <span class="min-w-0">
                <span class="block text-xs font-semibold text-foreground">{{ item.label }}</span>
                <span class="block text-[11px] leading-snug text-muted-foreground">{{ item.description }}</span>
              </span>
            </label>
          </div>
        </div>

        <div
          v-if="!roles.length"
          class="rounded-2xl border border-dashed border-border/80 bg-muted/15 p-8 text-center"
        >
          <p class="text-sm font-medium text-foreground">No custom roles yet</p>
          <p class="mt-1 text-xs text-muted-foreground">Create your first role below (for example, HR) and assign permissions.</p>
        </div>
      </section>

      <!-- Create new role -->
      <form
        v-if="canEdit"
        class="space-y-4 rounded-2xl border border-border/70 bg-card p-5 shadow-xs"
        @submit.prevent="create"
      >
        <div class="border-b border-border/50 pb-3">
          <h3 class="text-sm font-semibold tracking-tight">Create a new role</h3>
          <p class="text-xs text-muted-foreground">Pick a name and select the permissions this role should have.</p>
        </div>

        <div class="grid gap-3.5 sm:grid-cols-2">
          <div class="space-y-1.5">
            <FormLabel for="role-name" class="text-xs font-medium">Role name</FormLabel>
            <Input id="role-name" v-model="name" placeholder="e.g. HR Manager" class="rounded-xl" />
          </div>
          <div class="space-y-1.5">
            <FormLabel for="role-description" class="text-xs font-medium">Description</FormLabel>
            <Input id="role-description" v-model="description" placeholder="Optional short summary" class="rounded-xl" />
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <FormLabel class="text-xs font-medium">Permissions</FormLabel>
            <span class="text-[11px] text-muted-foreground tabular-nums">{{ selected.length }} selected</span>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <label
              v-for="item in catalog"
              :key="item.key"
              :class="[
                'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-sm transition-colors',
                selected.includes(item.key)
                  ? 'border-primary/35 bg-primary/[0.05]'
                  : 'border-border/60 bg-background/50 hover:border-border',
              ]"
            >
              <Checkbox
                class="mt-0.5"
                :model-value="selected.includes(item.key)"
                @update:model-value="(value) => togglePermission(item.key, value === true)"
              />
              <span class="min-w-0">
                <span class="block text-xs font-semibold text-foreground">{{ item.label }}</span>
                <span class="block text-[11px] leading-snug text-muted-foreground">{{ item.description }}</span>
              </span>
            </label>
          </div>
        </div>

        <div class="flex justify-end pt-1">
          <Button type="submit" class="gap-1.5 rounded-xl pointer-coarse:h-10" :disabled="isSaving || !name.trim() || !selected.length">
            <Plus class="size-4" /> Create role
          </Button>
        </div>
      </form>
      <p v-else class="text-xs text-muted-foreground">Ask an admin with the “Manage roles” permission to edit roles.</p>
    </template>
  </div>
</template>
