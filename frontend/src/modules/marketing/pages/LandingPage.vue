<script setup lang="ts">
import { ArrowRight, Play } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BrandOrbitShell from '@/components/layout/BrandOrbitShell.vue'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/modules/auth/auth.store'
import LandingAppPreview from '@/modules/marketing/components/LandingAppPreview.vue'
import ShareProductTour from '@/modules/shares/components/ShareProductTour.vue'

/** Public marketing home — orbit stage + live Home/Board preview + product tour. */
const auth = useAuthStore()
const tourOpen = ref(false)

const primaryCta = computed(() => {
  if (auth.isAuthenticated) return { name: 'home' as const, query: { startDay: '1' } }
  return { name: 'register' as const, query: { from: 'landing' } }
})
const primaryLabel = computed(() => (auth.isAuthenticated ? 'Open workspace' : 'Start free'))
</script>

<template>
  <BrandOrbitShell
    eyebrow="Workday OS · Standup · Meetings"
    headline="One place for"
    headline-accent="the workday."
    description="Standup, tasks, chat and meetings in one loop — mornings for shipping, not switching tools."
    header-hint="Work management for every team"
  >
    <template #header-actions>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="hidden gap-1.5 text-inherit hover:bg-white/10 sm:inline-flex lg:text-white lg:hover:bg-white/10"
        @click="tourOpen = true"
      >
        <Play class="size-3.5 fill-current" />
        Product tour
      </Button>
      <Button variant="ghost" size="sm" class="hidden text-inherit hover:bg-white/10 sm:inline-flex lg:text-white lg:hover:bg-white/10" as-child>
        <RouterLink :to="{ name: 'pricing' }">Pricing</RouterLink>
      </Button>
    </template>

    <div class="space-y-3 text-center short:space-y-2.5">
      <div class="space-y-1">
        <p class="text-xs font-semibold tracking-[0.16em] text-primary uppercase">Vector</p>
        <h1 class="text-xl font-semibold tracking-tight sm:text-[1.5rem]">Start your workday</h1>
        <p class="text-[13px] leading-snug text-muted-foreground sm:text-sm">
          Free includes standup, tasks, chat and meetings. No card needed.
        </p>
      </div>

      <LandingAppPreview class="mx-auto w-full max-w-[20rem]" />

      <div class="flex flex-col gap-2">
        <Button variant="brand" size="lg" class="w-full" as-child>
          <RouterLink :to="primaryCta">{{ primaryLabel }} <ArrowRight /></RouterLink>
        </Button>
        <ShareProductTour v-model="tourOpen" block from="landing-tour" />
        <Button variant="outline" size="lg" class="w-full" as-child>
          <RouterLink :to="{ name: 'pricing' }">See pricing</RouterLink>
        </Button>
        <Button v-if="!auth.isAuthenticated" variant="ghost" size="sm" class="w-full" as-child>
          <RouterLink :to="{ name: 'login' }">I already have an account</RouterLink>
        </Button>
        <Button v-else variant="ghost" size="sm" class="w-full" as-child>
          <RouterLink :to="{ name: 'home' }">Go to Home</RouterLink>
        </Button>
      </div>

      <nav class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground sm:text-xs" aria-label="Explore">
        <button type="button" class="hover:text-foreground hover:underline" @click="tourOpen = true">Watch tour</button>
        <span aria-hidden="true">·</span>
        <RouterLink :to="{ name: 'workday-preview' }" class="hover:text-foreground hover:underline">Workday preview</RouterLink>
        <span aria-hidden="true">·</span>
        <RouterLink :to="{ name: 'privacy' }" class="hover:text-foreground hover:underline">Privacy</RouterLink>
      </nav>
    </div>

    <template #footer>
      <nav class="flex flex-wrap justify-end gap-x-3 gap-y-1">
        <RouterLink :to="{ name: 'pricing' }" class="hover:text-foreground hover:underline lg:hover:text-white">Pricing</RouterLink>
        <RouterLink :to="{ name: 'workday-preview' }" class="hover:text-foreground hover:underline lg:hover:text-white">Workday</RouterLink>
        <RouterLink :to="{ name: 'privacy' }" class="hover:text-foreground hover:underline lg:hover:text-white">Privacy</RouterLink>
        <RouterLink :to="{ name: 'terms' }" class="hover:text-foreground hover:underline lg:hover:text-white">Terms</RouterLink>
      </nav>
    </template>
  </BrandOrbitShell>
</template>
