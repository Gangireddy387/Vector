<script setup lang="ts">
import { watchDebounced } from '@vueuse/core'
import { ClipboardList, PartyPopper, Pencil, Search, Users } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import ResponsiveTable from '@/components/common/ResponsiveTable.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { DateField } from '@/components/forms'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/lib/http'
import { todayInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { UserSummary } from '@/types/models'
import { type DailyRegister, type DailyRow, type DayStatus, attendanceApi } from '../attendance.api'
import { STATUS_META, canEditDay, dayLabel, formatMinutes, monthOf, timeInZone, viewerTimeZone, zoneDiffers } from '../utils'
import DayStatusBadge from './DayStatusBadge.vue'
import EditDayDialog from './EditDayDialog.vue'
import PersonMonthDialog from './PersonMonthDialog.vue'

const props = defineProps<{ canEdit: boolean }>()
const emit = defineEmits<{ loaded: [scope: DailyRegister['scope']] }>()

const ORDER: DayStatus[] = ['present', 'half_day', 'absent', 'missed_punch', 'in_progress', 'leave', 'unpaid_leave', 'holiday', 'weekly_off', 'upcoming', 'not_employed']

const date = ref(todayInput())
const search = ref('')
const register = ref<DailyRegister | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const statusFilter = ref<DayStatus | null>(null)
let request = 0

const personOpen = ref(false)
const person = ref<UserSummary | null>(null)
const editOpen = ref(false)
const editRow = ref<DailyRow | null>(null)

async function load() {
  if (!date.value) return
  const current = ++request
  loading.value = true
  try {
    const result = await attendanceApi.daily(date.value, search.value)
    if (current !== request) return
    register.value = result
    error.value = null
    emit('loaded', result.scope)
  } catch (failure) {
    if (current !== request) return
    error.value = getErrorMessage(failure)
    toast.error(error.value)
  } finally {
    if (current === request) loading.value = false
  }
}

void load()
watch(date, () => {
  statusFilter.value = null
  void load()
})
watchDebounced(search, () => void load(), { debounce: 300 })

const chips = computed(() =>
  ORDER.flatMap((status) => {
    const count = register.value?.counts[status] ?? 0
    return count ? [{ status, count }] : []
  }),
)
const total = computed(() => register.value?.rows.length ?? 0)
const rows = computed(() => (register.value?.rows ?? []).filter((row) => !statusFilter.value || row.status === statusFilter.value))
const zone = viewerTimeZone()
const today = computed(() => todayInput())

const subtitle = computed(() => {
  if (register.value?.scope === 'all') return 'Everyone in the organization'
  if (register.value?.scope === 'team') return 'People who report to you'
  return ''
})

/** Times are in the person's own zone, so a lead in another country still reads what the person's clock showed. */
const clock = (value: string | null | undefined, row: DailyRow) => (value ? timeInZone(value, row.timeZone) : '-')
const zoneHint = (row: DailyRow) => (zoneDiffers(row.timeZone) ? row.timeZone : null)
const anyOtherZone = computed(() => rows.value.some((row) => zoneDiffers(row.timeZone)))
const late = (row: DailyRow) => (row.record && row.record.lateMinutes > 0 ? formatMinutes(row.record.lateMinutes) : '-')
const worked = (row: DailyRow) => (row.record?.checkInAt ? formatMinutes(row.record.workedMinutes) : '-')

function openPerson(row: DailyRow) {
  person.value = row.user
  personOpen.value = true
}

function openEdit(row: DailyRow) {
  editRow.value = row
  editOpen.value = true
}

const editable = (row: DailyRow) => props.canEdit && canEditDay({ date: date.value, status: row.status }, today.value)
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <DateField v-model="date" :clearable="false" :presets="false" aria-label="Register date" class="pointer-coarse:h-10 sm:w-44" />
      <div class="relative min-w-0 sm:w-72">
        <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="search" type="search" placeholder="Search by name or email" aria-label="Search people" class="pl-9 pointer-coarse:h-10" />
      </div>
      <p v-if="subtitle" class="text-xs text-muted-foreground sm:ml-auto">{{ subtitle }}</p>
    </div>

    <!-- On a phone the chips sit in one row you swipe, instead of stacking into four lines above the people. -->
    <div v-if="chips.length" class="scrollbar-none -mx-3 flex gap-1.5 overflow-x-auto px-3 py-0.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:py-0 [&>button]:shrink-0" role="group" aria-label="Filter by status">
      <button
        type="button"
        :aria-pressed="!statusFilter"
        :class="cn('inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-xs', !statusFilter ? 'border-foreground/40 bg-muted' : 'border-border hover:bg-muted/60')"
        @click="statusFilter = null"
      >
        All <span class="tabular-nums">{{ total }}</span>
      </button>
      <button
        v-for="chip in chips"
        :key="chip.status"
        type="button"
        :aria-pressed="statusFilter === chip.status"
        :class="cn('inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap transition pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-xs', STATUS_META[chip.status].badge, statusFilter === chip.status ? 'ring-2 ring-foreground/50' : 'hover:brightness-95')"
        @click="statusFilter = statusFilter === chip.status ? null : chip.status"
      >
        {{ STATUS_META[chip.status].label }} <span class="tabular-nums">{{ chip.count }}</span>
      </button>
    </div>

    <p v-if="register?.holiday" class="flex items-center gap-2 rounded-md bg-violet-500/10 px-3 py-2 text-[13px] text-violet-700 dark:text-violet-300">
      <PartyPopper class="size-4 shrink-0" /> {{ dayLabel(date) }} is a holiday: {{ register.holiday.name }}.
    </p>

    <div v-if="loading && !register" class="space-y-2"><Skeleton v-for="index in 5" :key="index" class="h-14 rounded-xl" /></div>
    <EmptyState v-else-if="error && !register" :icon="ClipboardList" title="The register did not load" :description="error">
      <Button @click="load">Try again</Button>
    </EmptyState>
    <EmptyState v-else-if="register?.scope === 'none'" :icon="Users" title="No one reports to you yet" description="When you lead a team or head a department, the people in it appear here." />
    <EmptyState v-else-if="!rows.length" :icon="Users" :title="search || statusFilter ? 'No one matches' : 'No people to show'" :description="search || statusFilter ? 'Try a different search or status.' : undefined" />

    <!-- Cards until `xl`: a 7-column table does not fit beside the sidebar on a tablet or small laptop (the actions fell off the right edge). -->
    <ResponsiveTable v-else :class="cn(loading && 'opacity-60 transition-opacity')" :aria-busy="loading">
      <template #list>
        <ul class="grid gap-2 lg:grid-cols-2">
          <li v-for="row in rows" :key="row.user.id" class="min-w-0 rounded-xl border bg-card p-3 shadow-soft">
            <div class="flex items-start gap-3">
              <button type="button" class="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none" @click="openPerson(row)">
                <UserAvatar :user="row.user" size="md" class="shrink-0" />
                <span class="min-w-0">
                  <span class="block truncate text-sm font-semibold">{{ row.user.name }}</span>
                  <span v-if="row.user.title" class="block truncate text-xs text-muted-foreground">{{ row.user.title }}</span>
                </span>
              </button>
              <DayStatusBadge :status="row.status" class="shrink-0 self-center" />
            </div>
            <dl class="mt-2 grid grid-cols-3 gap-2 text-xs">
              <div><dt class="text-muted-foreground">In</dt><dd class="tabular-nums">{{ clock(row.record?.checkInAt, row) }}</dd></div>
              <div><dt class="text-muted-foreground">Out</dt><dd class="tabular-nums">{{ clock(row.record?.checkOutAt, row) }}</dd></div>
              <div><dt class="text-muted-foreground">Worked</dt><dd class="tabular-nums">{{ worked(row) }}</dd></div>
            </dl>
            <div v-if="row.record?.checkInIp || row.record?.checkInLocation" class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span v-if="row.record?.checkInIp" class="rounded bg-muted px-1.5 py-0.5 font-mono">IP: {{ row.record.checkInIp }}</span>
              <a
                v-if="row.record?.checkInLocation"
                :href="`https://www.google.com/maps?q=${row.record.checkInLocation.lat},${row.record.checkInLocation.lng}`"
                target="_blank"
                rel="noopener noreferrer"
                class="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:underline"
              >
                In GPS ({{ row.record.checkInLocation.lat.toFixed(4) }}, {{ row.record.checkInLocation.lng.toFixed(4) }})
              </a>
              <a
                v-if="row.record?.checkOutLocation"
                :href="`https://www.google.com/maps?q=${row.record.checkOutLocation.lat},${row.record.checkOutLocation.lng}`"
                target="_blank"
                rel="noopener noreferrer"
                class="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:underline"
              >
                Out GPS
              </a>
            </div>
            <div v-if="late(row) !== '-' || row.pendingRegularization || row.pendingLeave || editable(row)" class="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge v-if="late(row) !== '-'" variant="warning" class="rounded-full">Late {{ late(row) }}</Badge>
              <Badge v-if="zoneHint(row) && row.record?.checkInAt" variant="outline" class="rounded-full">Times in {{ zoneHint(row) }}</Badge>
              <Badge v-if="row.pendingRegularization" variant="soft" class="rounded-full">Request pending</Badge>
              <Badge v-if="row.pendingLeave" variant="soft" class="rounded-full">Leave pending</Badge>
              <Button v-if="editable(row)" variant="outline" size="xs" class="ml-auto pointer-coarse:h-10 pointer-coarse:px-3" @click="openEdit(row)"><Pencil /> Edit day</Button>
            </div>
          </li>
        </ul>
      </template>
      <template #table>
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b text-left text-xs text-muted-foreground">
              <th scope="col" class="px-3 py-2 font-medium">Person</th>
              <th scope="col" class="px-3 py-2 font-medium">Status</th>
              <th scope="col" class="px-3 py-2 font-medium whitespace-nowrap">Check-in</th>
              <th scope="col" class="px-3 py-2 font-medium whitespace-nowrap">Check-out</th>
              <th scope="col" class="px-3 py-2 font-medium whitespace-nowrap">Worked</th>
              <th scope="col" class="px-3 py-2 font-medium whitespace-nowrap">Late</th>
              <th scope="col" class="px-3 py-2 font-medium"><span class="sr-only">Notes and actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.user.id" class="cursor-pointer border-b transition-colors last:border-0 hover:bg-muted/40" @click="openPerson(row)">
              <td class="px-3 py-2">
                <button type="button" class="flex max-w-64 items-center gap-2.5 rounded-md text-left focus-visible:ring-[3px] focus-visible:ring-ring/30 focus-visible:outline-none" @click.stop="openPerson(row)">
                  <UserAvatar :user="row.user" size="md" class="shrink-0" />
                  <span class="min-w-0">
                    <span class="block truncate font-medium">{{ row.user.name }}</span>
                    <span v-if="row.user.title" class="block truncate text-xs text-muted-foreground">{{ row.user.title }}</span>
                  </span>
                </button>
              </td>
              <td class="px-3 py-2"><DayStatusBadge :status="row.status" /></td>
              <td class="px-3 py-2 whitespace-nowrap tabular-nums">{{ clock(row.record?.checkInAt, row) }}</td>
              <td class="px-3 py-2 whitespace-nowrap tabular-nums">{{ clock(row.record?.checkOutAt, row) }}</td>
              <td class="px-3 py-2 whitespace-nowrap tabular-nums">{{ worked(row) }}</td>
              <td class="px-3 py-2 whitespace-nowrap tabular-nums">{{ late(row) }}</td>
              <td class="px-3 py-2">
                <div class="flex flex-wrap items-center justify-end gap-2">
                  <span v-if="row.record?.checkInIp" class="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground" title="Punch-in IP (Org Admin only)">
                    {{ row.record.checkInIp }}
                  </span>
                  <a
                    v-if="row.record?.checkInLocation"
                    :href="`https://www.google.com/maps?q=${row.record.checkInLocation.lat},${row.record.checkInLocation.lng}`"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:underline"
                    title="Punch-in GPS (Org Admin only)"
                  >
                    GPS
                  </a>
                  <Badge v-if="zoneHint(row) && row.record?.checkInAt" variant="outline" class="rounded-full">Times in {{ zoneHint(row) }}</Badge>
                  <Badge v-if="row.pendingRegularization" variant="soft" class="rounded-full">Request pending</Badge>
                  <Badge v-if="row.pendingLeave" variant="soft" class="rounded-full">Leave pending</Badge>
                  <Button v-if="editable(row)" variant="outline" size="xs" @click.stop="openEdit(row)"><Pencil /> Edit day</Button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </ResponsiveTable>

    <p v-if="register && rows.length" class="text-xs text-muted-foreground">
      Times are shown in each person's own time zone<template v-if="anyOtherZone"> (labelled where it differs from yours, {{ zone }})</template>.
    </p>

    <PersonMonthDialog :open="personOpen" :user="person" :initial-month="monthOf(date)" :current-month="monthOf(today)" :can-edit="canEdit" @update:open="(value: boolean) => (personOpen = value)" @changed="load" />
    <EditDayDialog v-model:open="editOpen" :user="editRow?.user ?? null" :time-zone="editRow?.timeZone" :date="date" :record="editRow?.record ?? null" @saved="load" />
  </div>
</template>
