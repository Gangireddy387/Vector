<script setup lang="ts">
import { Label as LabelPrimitive } from 'reka-ui'
import { cn } from '@/lib/utils'

/** A label tied to a field by id; `small` is the muted caption used above compact grid fields. */
withDefaults(defineProps<{ for: string; small?: boolean; class?: string }>(), { small: false })
</script>

<template>
  <LabelPrimitive :for="$props.for" :class="cn(small ? 'text-xs text-muted-foreground' : 'text-sm font-medium', $props.class)">
    <slot />
  </LabelPrimitive>
</template>
