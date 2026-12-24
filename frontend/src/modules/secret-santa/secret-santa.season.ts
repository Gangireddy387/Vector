import { computed, ref } from 'vue'
import { bindSocketEvents } from '@/lib/socket-events'
import { secretSantaApi, type SeasonState } from './secret-santa.api'

const state = ref<SeasonState | null>(null)
let loading: Promise<void> | null = null

export function useSecretSantaSeason() {
  const menuVisible = computed(() => Boolean(state.value?.menuVisible))

  async function load(force = false) {
    if (!force && state.value) return
    if (loading) return loading
    loading = secretSantaApi
      .season()
      .then((next) => {
        state.value = next
      })
      .catch(() => {
        state.value = { season: null, menuVisible: false, drawOpen: false, canSchedule: false, canEnd: false }
      })
      .finally(() => {
        loading = null
      })
    return loading
  }

  function apply(next: SeasonState) {
    state.value = next
  }

  /** Reloads the menu when the scheduled draw starts, or when it is saved or cancelled. */
  function bindLive() {
    return bindSocketEvents({
      'secret-santa:updated': () => {
        void load(true)
      },
    })
  }

  return { state, menuVisible, load, apply, bindLive }
}
