<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useAppLoader } from '@/composables/useAppLoader'

/**
 * A slim brand-coloured bar across the top while a page opens. Pages that are already loaded open instantly and
 * never show it; it appears only when a page takes a moment, then trickles forward and snaps to the end.
 */
const { state } = useAppLoader()

const SHOW_AFTER_MS = 120
const visible = ref(false)
const width = ref(0)
let showTimer: ReturnType<typeof setTimeout> | undefined
let doneTimer: ReturnType<typeof setTimeout> | undefined
let trickle: ReturnType<typeof setInterval> | undefined

function begin() {
  clearTimeout(doneTimer)
  clearInterval(trickle)
  visible.value = true
  width.value = 14
  trickle = setInterval(() => {
    width.value += (92 - width.value) * 0.09
  }, 180)
}

function finish() {
  clearInterval(trickle)
  width.value = 100
  doneTimer = setTimeout(() => {
    visible.value = false
    width.value = 0
  }, 360)
}

watch(
  () => state.navigating,
  (navigating) => {
    if (navigating) {
      clearTimeout(showTimer)
      showTimer = setTimeout(begin, SHOW_AFTER_MS)
    } else {
      clearTimeout(showTimer)
      if (visible.value) finish()
    }
  },
)

onBeforeUnmount(() => {
  clearTimeout(showTimer)
  clearTimeout(doneTimer)
  clearInterval(trickle)
})
</script>

<template>
  <div
    class="route-progress pointer-events-none fixed inset-x-0 top-0 z-[390] h-[3px] transition-opacity duration-300"
    :class="visible ? 'opacity-100' : 'opacity-0'"
    aria-hidden="true"
  >
    <div class="route-progress__bar relative h-full bg-brand transition-[width] duration-300 ease-out" :style="{ width: `${width}%` }">
      <span class="route-progress__head" />
    </div>
  </div>
</template>

<style scoped>
.route-progress__bar {
  border-radius: 0 999px 999px 0;
  box-shadow: 0 0 12px color-mix(in oklch, var(--primary) 70%, transparent);
}
/* The glowing tip that makes it feel like it is travelling. */
.route-progress__head {
  position: absolute;
  top: 50%;
  right: 0;
  width: 5rem;
  height: 6px;
  transform: translateY(-50%);
  background: radial-gradient(closest-side, color-mix(in oklch, var(--primary) 85%, white), transparent);
  filter: blur(2px);
}
</style>
