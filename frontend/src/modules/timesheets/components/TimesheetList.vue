<script setup lang="ts">
import { CheckCircle2, Eye, Hourglass, Undo2 } from 'lucide-vue-next'
import ResponsiveTable from '@/components/common/ResponsiveTable.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { timeAgo } from '@/lib/format'
import { useAuthStore } from '@/modules/auth/auth.store'
import { canReviewSheet, formatHoursMinutes, formatWeekRange, waitingInfo } from '../timesheet-format'
import type { Timesheet } from '../timesheets.api'
import TimesheetStatusBadge from './TimesheetStatusBadge.vue'

/**
 * People's timesheets as rows on phones and tablets and as a table on large screens: person, week and activities,
 * hours, status, how long it has been waiting, and Open / Send back / Approve.
 */
defineProps<{
  timesheets: Timesheet[]
  /** Show a checkbox on sheets that can be approved, for acting on several at once. */
  selectable?: boolean
  /** Show each sheet's status (the review queue only holds submitted sheets, so it hides this). */
  showStatus?: boolean
  /** A sheet being approved right now. */
  busyId?: string | null
  /** Something else is going on (a bulk action): row actions wait. */
  disabled?: boolean
}>()

const selected = defineModel<string[]>('selected', { default: () => [] })

const emit = defineEmits<{ open: [sheet: Timesheet]; approve: [sheet: Timesheet]; sendBack: [sheet: Timesheet] }>()

const auth = useAuthStore()

const reviewable = (sheet: Timesheet) => canReviewSheet(sheet, auth.user?.id)
const waiting = (sheet: Timesheet) => (sheet.status === 'submitted' ? waitingInfo(sheet.submittedAt) : null)
const waitingLong = (sheet: Timesheet) => waiting(sheet)?.overdue === true
const nameOf = (sheet: Timesheet) => sheet.user?.name ?? 'Unknown person'
const activities = (sheet: Timesheet) => `${sheet.entries.length} ${sheet.entries.length === 1 ? 'activity' : 'activities'}`

function toggle(sheet: Timesheet, checked: boolean | 'indeterminate') {
  const rest = selected.value.filter((id) => id !== sheet.id)
  selected.value = checked === true ? [...rest, sheet.id] : rest
}

const isSelected = (sheet: Timesheet) => selected.value.includes(sheet.id)
</script>

<template>
  <ResponsiveTable>
    <template #list>
      <ul class="divide-y divide-border/60">
        <li v-for="sheet in timesheets" :key="sheet.id" class="space-y-2.5 px-3 py-3 sm:px-4" :class="waitingLong(sheet) && 'bg-warning/5'">
          <div class="flex items-start gap-3">
            <span v-if="selectable && reviewable(sheet)" class="mt-2.5 flex size-4 shrink-0 items-center justify-center">
              <!-- A 40px tap area around the small checkbox, without taking more room -->
              <label class="-m-3 flex size-10 shrink-0 items-center justify-center pointer-fine:m-0 pointer-fine:size-4">
                <Checkbox
                  :model-value="isSelected(sheet)"
                  :aria-label="`Select ${nameOf(sheet)}`"
                  @update:model-value="(checked: boolean | 'indeterminate') => toggle(sheet, checked)"
                />
              </label>
            </span>
            <UserAvatar :user="sheet.user" size="md" />
            <div class="min-w-0 flex-1">
              <button
                type="button"
                class="block max-w-full truncate rounded-sm text-start text-sm font-medium hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                @click="emit('open', sheet)"
              >
                {{ nameOf(sheet) }}
              </button>
              <p v-if="sheet.user?.title" class="truncate text-xs text-muted-foreground">{{ sheet.user.title }}</p>
              <p class="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {{ formatWeekRange(sheet.weekStart) }} · {{ activities(sheet) }}
              </p>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-1">
              <span class="text-sm font-semibold tabular-nums">{{ formatHoursMinutes(sheet.totalMinutes) }}</span>
              <TimesheetStatusBadge v-if="showStatus" :status="sheet.status" />
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Badge v-if="waitingLong(sheet)" variant="warning" class="rounded-full"><Hourglass /> {{ waiting(sheet)!.label }}</Badge>
            <p v-else-if="sheet.submittedAt" class="text-xs text-muted-foreground">Sent {{ timeAgo(sheet.submittedAt) }}</p>
            <!-- On a phone the buttons share the width (Approve alone on its line when three do not fit) -->
            <div class="flex flex-wrap items-center gap-2 max-sm:w-full sm:ms-auto">
              <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :aria-label="`Open ${nameOf(sheet)}'s timesheet`" @click="emit('open', sheet)">
                <Eye /> Open
              </Button>
              <template v-if="reviewable(sheet)">
                <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :disabled="Boolean(busyId) || disabled" @click="emit('sendBack', sheet)">
                  <Undo2 /> Send back
                </Button>
                <Button size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :loading="busyId === sheet.id" :disabled="Boolean(busyId) || disabled" @click="emit('approve', sheet)">
                  <CheckCircle2 /> Approve
                </Button>
              </template>
            </div>
          </div>
        </li>
      </ul>
    </template>

    <template #table>
      <table class="w-full text-left text-sm">
        <thead>
          <tr class="border-b border-border/70 bg-muted/40 text-xs text-muted-foreground">
            <th v-if="selectable" scope="col" class="w-10 px-3 py-2"><span class="sr-only">Select</span></th>
            <th scope="col" class="px-3 py-2 font-medium">Person</th>
            <th scope="col" class="px-3 py-2 font-medium">Week</th>
            <th scope="col" class="px-3 py-2 text-right font-medium">Hours</th>
            <th v-if="showStatus" scope="col" class="px-3 py-2 font-medium">Status</th>
            <th scope="col" class="px-3 py-2 font-medium">Sent</th>
            <th scope="col" class="px-3 py-2 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="sheet in timesheets"
            :key="sheet.id"
            class="border-b border-border/50 transition-colors last:border-0 hover:bg-muted/30"
            :class="[waitingLong(sheet) && 'bg-warning/5', isSelected(sheet) && 'bg-primary/5']"
          >
            <td v-if="selectable" class="px-3 py-2.5">
              <label v-if="reviewable(sheet)" class="-m-3 flex size-10 items-center justify-center pointer-fine:m-0 pointer-fine:size-4">
                <Checkbox
                  :model-value="isSelected(sheet)"
                  :aria-label="`Select ${nameOf(sheet)}`"
                  @update:model-value="(checked: boolean | 'indeterminate') => toggle(sheet, checked)"
                />
              </label>
            </td>
            <td class="px-3 py-2.5">
              <div class="flex min-w-0 items-center gap-2.5">
                <UserAvatar :user="sheet.user" size="md" />
                <div class="min-w-0">
                  <button
                    type="button"
                    class="block max-w-full truncate rounded-sm text-start font-medium hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                    @click="emit('open', sheet)"
                  >
                    {{ nameOf(sheet) }}
                  </button>
                  <p v-if="sheet.user?.title" class="truncate text-xs text-muted-foreground">{{ sheet.user.title }}</p>
                </div>
              </div>
            </td>
            <td class="px-3 py-2.5 whitespace-nowrap">
              <p class="tabular-nums">{{ formatWeekRange(sheet.weekStart) }}</p>
              <p class="text-xs text-muted-foreground">{{ activities(sheet) }}</p>
            </td>
            <td class="px-3 py-2.5 text-right font-semibold tabular-nums">{{ formatHoursMinutes(sheet.totalMinutes) }}</td>
            <td v-if="showStatus" class="px-3 py-2.5"><TimesheetStatusBadge :status="sheet.status" /></td>
            <td class="px-3 py-2.5 whitespace-nowrap">
              <Badge v-if="waitingLong(sheet)" variant="warning" class="rounded-full"><Hourglass /> {{ waiting(sheet)!.label }}</Badge>
              <span v-else-if="sheet.submittedAt" class="text-muted-foreground">Sent {{ timeAgo(sheet.submittedAt) }}</span>
              <span v-else class="text-muted-foreground">–</span>
            </td>
            <td class="px-3 py-2.5">
              <div class="flex justify-end gap-1.5">
                <Button variant="outline" size="sm" class="pointer-coarse:h-10" :aria-label="`Open ${nameOf(sheet)}'s timesheet`" @click="emit('open', sheet)"><Eye /> Open</Button>
                <template v-if="reviewable(sheet)">
                  <Button variant="outline" size="sm" class="pointer-coarse:h-10" :disabled="Boolean(busyId) || disabled" @click="emit('sendBack', sheet)"><Undo2 /> Send back</Button>
                  <Button size="sm" class="pointer-coarse:h-10" :loading="busyId === sheet.id" :disabled="Boolean(busyId) || disabled" @click="emit('approve', sheet)">
                    <CheckCircle2 /> Approve
                  </Button>
                </template>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </ResponsiveTable>
</template>
