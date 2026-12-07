<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import AppLoader from '@/components/common/AppLoader.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import OfflineBanner from '@/components/common/OfflineBanner.vue'
import PromptTextDialog from '@/components/common/PromptTextDialog.vue'
import RouteProgress from '@/components/common/RouteProgress.vue'
import SendEffectOverlay from '@/components/common/SendEffectOverlay.vue'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useDevice } from '@/composables/useDevice'
import { useTheme } from '@/composables/useTheme'

/** The call layer (sound, small call window) loads in its own file, so it never slows down the first page. */
const CallHost = defineAsyncComponent(() => import('@/modules/meetings/components/CallHost.vue'))

const { isDesktop } = useDevice()
const { resolvedTheme } = useTheme()
</script>

<template>
  <a
    href="#main-content"
    class="sr-only z-[100] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
  >
    Skip to main content
  </a>
  <RouteProgress />
  <AppLoader />
  <TooltipProvider :delay-duration="250">
    <div class="flex min-h-dvh flex-col">
      <OfflineBanner class="shrink-0" />
      <div class="min-h-0 flex-1">
        <RouterView />
      </div>
    </div>
    <ConfirmDialog />
    <PromptTextDialog />
    <SendEffectOverlay />
    <CallHost />
    <Toaster
      :position="isDesktop ? 'bottom-right' : 'top-center'"
      :close-button-position="isDesktop ? 'top-left' : 'top-right'"
      :offset="isDesktop ? 16 : { top: 'max(0.75rem, env(safe-area-inset-top))', right: '0.75rem', left: '0.75rem' }"
      :theme="resolvedTheme"
      close-button
      rich-colors
      class="vector-toaster"
    />
  </TooltipProvider>
</template>
