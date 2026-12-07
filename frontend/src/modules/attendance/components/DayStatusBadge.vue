<script setup lang="ts">
import { cn } from '@/lib/utils'
import type { DayStatus } from '../attendance.api'
import { STATUS_META } from '../utils'

defineProps<{ status: DayStatus; class?: string }>()
</script>

<template>
  <span
    :class="cn('inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium whitespace-nowrap', STATUS_META[status].badge, $props.class)"
  >
    {{ STATUS_META[status].label }}
  </span>
</template>
