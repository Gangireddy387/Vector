<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { monthLabel, shiftMonth } from '../utils'

defineProps<{ currentMonth: string; disabled?: boolean }>()
const month = defineModel<string>({ required: true })
</script>

<template>
  <div class="flex max-w-full flex-wrap items-center gap-1.5">
    <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Previous month" :disabled="disabled" @click="month = shiftMonth(month, -1)"><ChevronLeft /></Button>
    <span class="min-w-28 text-center text-sm font-semibold tabular-nums sm:min-w-32" aria-live="polite">{{ monthLabel(month) }}</span>
    <Button variant="outline" size="icon-sm" class="pointer-coarse:size-10" aria-label="Next month" :disabled="disabled" @click="month = shiftMonth(month, 1)"><ChevronRight /></Button>
    <Button v-if="month !== currentMonth" variant="ghost" size="sm" class="pointer-coarse:h-10" :disabled="disabled" @click="month = currentMonth">This month</Button>
  </div>
</template>
