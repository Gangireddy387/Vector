import type { BadgeVariants } from '@/components/ui/badge'
import type { BoardStatus } from './timesheets.api'

export const STATUS_LABEL: Record<BoardStatus, string> = {
  missing: 'Not started',
  draft: 'Draft',
  submitted: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Sent back',
}

/** How the person's own sheet reads on their page ("Submitted" instead of the reviewer's "Waiting for review"). */
export const EMPLOYEE_STATUS_LABEL: Record<BoardStatus, string> = {
  ...STATUS_LABEL,
  submitted: 'Submitted',
}

export const STATUS_VARIANT: Record<BoardStatus, BadgeVariants['variant']> = {
  missing: 'secondary',
  draft: 'outline',
  submitted: 'warning',
  approved: 'success',
  rejected: 'destructive',
}

/** A submitted sheet that has been waiting longer than this is highlighted for reviewers. */
export const WAITING_HIGHLIGHT_DAYS = 2

/** Whole days since a timestamp, or 0 when there is none. */
export function daysSince(timestamp: string | null | undefined, now = Date.now()) {
  if (!timestamp) return 0
  const time = new Date(timestamp).getTime()
  return Number.isNaN(time) ? 0 : Math.max(0, Math.floor((now - time) / 86_400_000))
}

export const isWaitingTooLong = (timestamp: string | null | undefined, now = Date.now()) =>
  daysSince(timestamp, now) > WAITING_HIGHLIGHT_DAYS
