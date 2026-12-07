<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Asked when pulling in entries (last week, task time logs) while the sheet already has some. */
defineProps<{ open: boolean; title: string; description: string }>()
const emit = defineEmits<{ choose: [mode: 'replace' | 'merge']; cancel: [] }>()
</script>

<template>
  <Dialog :open="open" @update:open="(value: boolean) => !value && emit('cancel')">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ description }}</DialogDescription>
      </DialogHeader>
      <DialogFooter class="gap-2 sm:flex-wrap">
        <Button variant="outline" class="pointer-coarse:h-10" @click="emit('cancel')">Cancel</Button>
        <Button variant="outline" class="pointer-coarse:h-10" @click="emit('choose', 'merge')">Add to what is there</Button>
        <Button variant="destructive" class="pointer-coarse:h-10" @click="emit('choose', 'replace')">Replace my entries</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
