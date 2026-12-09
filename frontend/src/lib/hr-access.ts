import { readonly, ref } from 'vue'
import { http } from '@/lib/http'

/** What the signed-in person can do in Attendance and Timesheets (from `GET /hr/access`). */
export interface HrAccess {
  /** Organization admin, or a custom role with the `workspace.hr` permission: sees everyone, closes months, exports payroll. */
  hr: boolean
  /** Organization admin only: sees sensitive punch IP and GPS coordinates. */
  admin?: boolean
  /** HR, or someone who leads a team / heads a department: reviews requests and timesheets of the people who report to them. */
  reviewer: boolean
}

const access = ref<HrAccess | null>(null)
const loaded = ref(false)
let pending: Promise<void> | null = null

async function load(force = false) {
  if (loaded.value && !force) return
  pending ??= http
    .get<HrAccess>('/hr/access')
    .then((response) => {
      access.value = response.data
      loaded.value = true
    })
    .catch(() => {
      access.value = { hr: false, admin: false, reviewer: false }
    })
    .finally(() => {
      pending = null
    })
  await pending
}

/** Shared by the Attendance and Timesheets pages so the sidebar and tabs agree on who sees what. */
export function useHrAccess() {
  return { access: readonly(access), loaded: readonly(loaded), load }
}

/** Forget the cached answer, e.g. after switching organization. */
export function resetHrAccess() {
  access.value = null
  loaded.value = false
}
