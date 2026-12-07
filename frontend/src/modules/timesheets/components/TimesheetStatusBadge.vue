<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { STATUS_LABEL, STATUS_VARIANT } from '../timesheet-status'
import type { BoardStatus } from '../timesheets.api'

defineProps<{ status: BoardStatus }>()
</script>

<template>
  <Badge :variant="STATUS_VARIANT[status]" class="rounded-full">{{ STATUS_LABEL[status] }}</Badge>
</template>
