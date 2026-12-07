<script setup lang="ts">
import { computed } from 'vue'
import BrandMark from '@/components/layout/BrandMark.vue'
import { useAppLoader } from '@/composables/useAppLoader'

/**
 * Full-screen branded loader for sign-in, sign-out and organization switches, and a floating variant for pages that are
 * slow to open. Styles live in public/boot-loader.css so the first-paint splash in index.html looks identical.
 */
const { state } = useAppLoader()

const view = computed(() => {
  if (state.kind) return { variant: 'full', title: state.title, subtitle: state.subtitle }
  if (state.navigating && state.slow) return { variant: 'page', title: 'Loading', subtitle: 'Just a moment…' }
  return null
})
</script>

<template>
  <Transition name="vx-fade">
    <div v-if="view" :key="view.variant" class="vx-loader" :data-variant="view.variant" role="status" aria-live="polite" aria-busy="true">
      <div class="vx-loader__aurora" />
      <div class="vx-loader__grid" />
      <div class="vx-loader__card">
        <div class="vx-loader__stage">
          <span class="vx-loader__ping" />
          <span class="vx-loader__ping" />
          <span class="vx-loader__ping" />
          <span class="vx-loader__orbit" />
          <span class="vx-loader__orbit vx-loader__orbit--inner" />
          <div class="vx-loader__tile">
            <BrandMark class="vx-loader__mark" />
          </div>
        </div>
        <p class="vx-loader__title">{{ view.title }}</p>
        <p class="vx-loader__subtitle">{{ view.subtitle }}</p>
        <div class="vx-loader__bar" />
      </div>
    </div>
  </Transition>
</template>
