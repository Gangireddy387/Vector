<script setup lang="ts">
import { Check, X } from 'lucide-vue-next'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import type { Regularization } from '../attendance.api'
import { REGULARIZATION_META, dayLabel, timeRange } from '../utils'

/** Correction requests as cards: who, which day, the times they ask for, why, and the answer. */
defineProps<{
  items: Regularization[]
  /** `mine`: show Cancel on pending requests. `team`: show the person and Approve / Reject. */
  mode: 'mine' | 'team'
  timeZone?: string
  busyId?: string | null
  /** Team mode: whether the signed-in person may decide this request (never their own). */
  canDecide?: (item: Regularization) => boolean
}>()
const emit = defineEmits<{ cancel: [item: Regularization]; approve: [item: Regularization]; reject: [item: Regularization] }>()
</script>

<template>
  <ul class="space-y-2">
    <li v-for="item in items" :key="item.id" class="rounded-xl border bg-card p-3 shadow-soft sm:p-4">
      <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div class="flex min-w-0 items-center gap-2.5">
          <UserAvatar v-if="mode === 'team' && item.user" :user="item.user" size="md" />
          <div class="min-w-0">
            <p v-if="mode === 'team' && item.user" class="truncate text-sm font-semibold">{{ item.user.name }}</p>
            <p :class="mode === 'team' ? 'text-xs text-muted-foreground' : 'text-sm font-semibold'">{{ dayLabel(item.workDate) }}</p>
          </div>
        </div>
        <Badge :variant="REGULARIZATION_META[item.status].variant" class="rounded-full">{{ REGULARIZATION_META[item.status].label }}</Badge>
      </div>

      <dl class="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px] sm:gap-x-6">
        <dt class="text-muted-foreground">Asked for</dt>
        <dd class="tabular-nums">{{ timeRange(item.checkInAt, item.checkOutAt, timeZone) }}</dd>
        <dt class="text-muted-foreground">Reason</dt>
        <dd class="min-w-0 break-words">{{ item.reason }}</dd>
        <template v-if="item.status === 'approved' || item.status === 'rejected'">
          <dt class="text-muted-foreground">{{ item.status === 'approved' ? 'Approved by' : 'Rejected by' }}</dt>
          <dd class="min-w-0 break-words">{{ item.reviewedBy?.name ?? 'Reviewer' }}<span v-if="item.reviewedAt" class="text-muted-foreground"> · {{ formatDateTime(item.reviewedAt) }}</span></dd>
        </template>
        <template v-if="item.reviewNote">
          <dt class="text-muted-foreground">Note</dt>
          <dd class="min-w-0 break-words">{{ item.reviewNote }}</dd>
        </template>
      </dl>

      <div v-if="item.status === 'pending' && mode === 'mine'" class="mt-3 flex justify-end">
        <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :loading="busyId === item.id" @click="emit('cancel', item)">Cancel request</Button>
      </div>
      <div v-else-if="item.status === 'pending' && mode === 'team'" class="mt-3 flex flex-wrap justify-end gap-2">
        <p v-if="canDecide && !canDecide(item)" class="mr-auto self-center text-xs text-muted-foreground">Someone else needs to review your own request.</p>
        <template v-else>
          <Button variant="outline" size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :disabled="busyId === item.id" @click="emit('reject', item)"><X /> Reject</Button>
          <Button size="sm" class="max-sm:flex-1 pointer-coarse:h-10" :loading="busyId === item.id" @click="emit('approve', item)"><Check /> Approve</Button>
        </template>
      </div>
    </li>
  </ul>
</template>
