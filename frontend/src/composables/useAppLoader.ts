import { reactive } from 'vue'

/**
 * The application-wide loader.
 *
 * - An overlay for moments the whole app changes hands: signing in, signing out, switching organization.
 * - A slim progress bar for every page change (RouteProgress), which escalates to a floating loader when a page is
 *   slow to arrive (AppLoader), so a dropped connection never looks like a frozen app.
 *
 * Module-level state, so the router and the auth store can drive it without a component context.
 */
export type LoaderKind = 'signin' | 'signout' | 'switch'

const COPY: Record<LoaderKind, { title: string; subtitle: string }> = {
  signin: { title: 'Signing you in', subtitle: 'Getting your workday ready…' },
  signout: { title: 'Signing you out', subtitle: 'Securing your session…' },
  switch: { title: 'Switching workspace', subtitle: 'Loading projects and people…' },
}

/** An overlay stays at least this long, so a fast sign-in is a smooth moment rather than a flash. */
const MIN_VISIBLE_MS = 750
/** Never leave someone behind an overlay if the expected page change never comes. */
const SAFETY_MS = 9000
/** A page that takes longer than this gets the floating loader, not just the top bar. */
const SLOW_NAVIGATION_MS = 1200

const state = reactive({
  kind: null as LoaderKind | null,
  title: '',
  subtitle: '',
  navigating: false,
  slow: false,
})

let shownAt = 0
let hideTimer: ReturnType<typeof setTimeout> | undefined
let safetyTimer: ReturnType<typeof setTimeout> | undefined
let slowTimer: ReturnType<typeof setTimeout> | undefined

export function showLoader(kind: LoaderKind, copy?: { title?: string; subtitle?: string }) {
  clearTimeout(hideTimer)
  clearTimeout(safetyTimer)
  state.kind = kind
  state.title = copy?.title ?? COPY[kind].title
  state.subtitle = copy?.subtitle ?? COPY[kind].subtitle
  shownAt = Date.now()
  safetyTimer = setTimeout(() => hideLoader({ immediately: true }), SAFETY_MS)
}

export function hideLoader(options: { immediately?: boolean } = {}) {
  if (!state.kind) return
  clearTimeout(hideTimer)
  const wait = options.immediately ? 0 : Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt))
  hideTimer = setTimeout(() => {
    clearTimeout(safetyTimer)
    state.kind = null
  }, wait)
}

export function startNavigation() {
  state.navigating = true
  clearTimeout(slowTimer)
  slowTimer = setTimeout(() => {
    state.slow = true
  }, SLOW_NAVIGATION_MS)
}

export function endNavigation() {
  clearTimeout(slowTimer)
  state.navigating = false
  state.slow = false
}

export function useAppLoader() {
  return { state, showLoader, hideLoader, startNavigation, endNavigation }
}
