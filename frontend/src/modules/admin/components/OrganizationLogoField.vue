<script setup lang="ts">
import { ImagePlus, Loader2, Trash2, Upload } from 'lucide-vue-next'
import { computed, ref, useTemplateRef } from 'vue'
import { toast } from 'vue-sonner'
import ImageCropDialog from '@/components/common/ImageCropDialog.vue'
import { analyzeLogo, type LogoTraits } from '@/components/common/OrganizationLogo.vue'
import { Button } from '@/components/ui/button'
import { colorFromImage } from '@/lib/brand-theme'
import { assetUrl, getErrorMessage } from '@/lib/http'
import { ACCEPTED_IMAGE_TYPES, assertImageFile } from '@/lib/image'
import { useWorkspaceStore } from '@/stores/workspace.store'

const workspace = useWorkspaceStore()
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const isUploading = ref(false)
const isRemoving = ref(false)
const isDragging = ref(false)
const pendingFile = ref<File | null>(null)
const isCropOpen = ref(false)

const logo = computed(() => assetUrl(workspace.settings.logoUrl))
/** The preview matches how the team sees the logo: wide box for wordmarks, no backing behind transparent logos. */
const traits = ref<LogoTraits>({ wide: false, transparent: false, darkInk: false })
const logoIsWide = computed(() => traits.value.wide)
function measure(event: Event) {
  const image = event.target as HTMLImageElement
  if (image.naturalWidth && image.naturalHeight) traits.value = analyzeLogo(image)
}

/** A chosen or dropped image first opens the adjust dialog; nothing is uploaded until "Save logo". */
function pick(file: File | undefined) {
  if (fileInput.value) fileInput.value.value = ''
  if (!file) return
  try {
    assertImageFile(file)
  } catch (error) {
    toast.error(getErrorMessage(error))
    return
  }
  pendingFile.value = file
  isCropOpen.value = true
}

async function upload(blob: Blob, fileName: string) {
  isUploading.value = true
  try {
    await workspace.uploadLogo(blob, fileName)
    isCropOpen.value = false
    const color = workspace.settings.brandColor ? null : await colorFromImage(logo.value!).catch(() => null)
    if (color) {
      toast.success('Organization logo updated', {
        description: 'Give the whole app your logo’s colour?',
        action: { label: 'Use logo colour', onClick: () => workspace.update({ brandColor: color }).catch((error) => toast.error(getErrorMessage(error))) },
      })
    } else toast.success('Organization logo updated')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isUploading.value = false
  }
}

async function remove() {
  isRemoving.value = true
  try {
    await workspace.removeLogo()
    toast.success('Organization logo removed')
  } catch (error) {
    toast.error(getErrorMessage(error))
  } finally {
    isRemoving.value = false
  }
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  pick(event.dataTransfer?.files[0])
}
</script>

<template>
  <div
    class="flex flex-col gap-4 rounded-xl border border-dashed p-4 transition-colors sm:flex-row sm:items-center"
    :class="isDragging ? 'border-primary bg-primary/[0.04]' : 'border-border/70 bg-muted/20'"
    @dragover.prevent="isDragging = true"
    @dragleave="isDragging = false"
    @drop.prevent="onDrop"
  >
    <button
      type="button"
      class="group relative flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-background/80 shadow-xs outline-none transition hover:border-primary/40 focus-visible:ring-4 focus-visible:ring-ring/30 sm:w-auto"
      :class="[
        logo && (traits.transparent ? 'border-border/70 bg-transparent' : 'border-border/70 bg-white'),
        logo && logoIsWide ? 'sm:w-56' : 'sm:w-24',
      ]"
      :aria-label="logo ? 'Change organization logo' : 'Upload organization logo'"
      :disabled="isUploading"
      @click="fileInput?.click()"
    >
      <img
        v-if="logo"
        :src="logo"
        :alt="`${workspace.settings.name} logo`"
        class="size-full object-contain p-2"
        :class="traits.transparent && traits.darkInk && 'dark:drop-shadow-[0_0_1px_rgb(255_255_255/0.9)] dark:drop-shadow-[0_0_6px_rgb(255_255_255/0.25)]'"
        @load="measure"
      />
      <div v-else class="flex flex-col items-center gap-1 text-muted-foreground">
        <ImagePlus class="size-6" />
        <span class="text-[10px] font-medium">Drop logo</span>
      </div>
      <span
        class="absolute inset-0 flex items-center justify-center bg-black/45 text-white transition-opacity"
        :class="isUploading || isDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'"
      >
        <Loader2 v-if="isUploading" class="size-6 animate-spin" />
        <Upload v-else class="size-6" />
      </span>
    </button>

    <div class="min-w-0 flex-1 space-y-2.5">
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button type="button" size="sm" variant="outline" class="rounded-xl max-sm:w-full" :loading="isUploading" @click="fileInput?.click()">
          <Upload class="size-3.5" /> {{ logo ? 'Change logo' : 'Upload logo' }}
        </Button>
        <Button
          v-if="logo"
          type="button"
          size="sm"
          variant="ghost"
          class="rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive max-sm:w-full"
          :loading="isRemoving"
          @click="remove"
        >
          <Trash2 class="size-3.5" /> Remove
        </Button>
      </div>
      <p class="text-xs leading-relaxed text-muted-foreground">
        PNG, JPEG, WebP or GIF — square icon or wide wordmark. Drag &amp; drop anywhere in this box, then crop and zoom before saving.
      </p>
    </div>

    <input
      ref="fileInput"
      type="file"
      class="hidden"
      :accept="ACCEPTED_IMAGE_TYPES.join(',')"
      @change="pick(($event.target as HTMLInputElement).files?.[0])"
    />

    <ImageCropDialog v-model:open="isCropOpen" variant="logo" :file="pendingFile" :saving="isUploading" @save="upload" />
  </div>
</template>
