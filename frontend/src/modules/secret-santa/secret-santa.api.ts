import { http } from '@/lib/http'
import type { UserSummary } from '@/types/models'

export type DrawStatus = 'draft' | 'shuffled' | 'sent' | 'closed'
export type EmailStatus = 'pending' | 'sent' | 'failed' | 'skipped'

export interface SantaPerson {
  id: string
  name: string
  email: string
  avatarColor: string
  avatarUrl?: string | null
}

export interface AdminTeam {
  id: string
  name: string
  departmentName: string | null
  eligibleCount: number
  openDraw: { id: string; status: DrawStatus; name: string } | null
  lastClosedDraw: { id: string; status: DrawStatus; name: string } | null
  history: Array<{ id: string; status: DrawStatus; name: string; closedAt: string | null }>
}

export interface AdminDraw {
  id: string
  name: string
  status: DrawStatus
  sentAt: string | null
  closedAt: string | null
  emailMembers: boolean
  team: { id: string; name: string; departmentName: string | null }
  eligible: SantaPerson[]
  skipped: Array<SantaPerson & { reason: string }>
  participants: Array<{
    user: UserSummary | null
    email: string
    emailStatus: EmailStatus
    confirmedAt: string | null
  }>
}

export interface SantaSeason {
  id: string
  year: number
  date: string
  time: string
  timezone: string
  drawAt: string
  endedAt: string | null
  emailMembers: boolean
}

export interface SeasonState {
  season: SantaSeason | null
  menuVisible: boolean
  drawOpen: boolean
  canSchedule: boolean
  canEnd: boolean
}

export interface MyDraw {
  id: string
  name: string
  status: DrawStatus
  sentAt: string | null
  teamName: string
  confirmedAt: string | null
  giftFor: { id: string; name: string; avatarColor: string; avatarUrl?: string | null } | null
}

export const secretSantaApi = {
  season: () => http.get<SeasonState>('/secret-santa/season').then((r) => r.data),
  schedule: (date: string, time: string, sendEmail: boolean) =>
    http.put<SeasonState>('/secret-santa/schedule', { date, time, sendEmail }).then((r) => r.data),
  endSeason: () => http.post<SeasonState>('/secret-santa/schedule/end').then((r) => r.data),
  me: () => http.get<{ draws: MyDraw[] }>('/secret-santa/me').then((r) => r.data.draws),
  admin: () => http.get<{ teams: AdminTeam[] }>('/secret-santa/admin').then((r) => r.data.teams),
  draw: (drawId: string) => http.get<AdminDraw>(`/secret-santa/draws/${drawId}`).then((r) => r.data),
  create: (teamId: string) => http.post<AdminDraw>('/secret-santa/draws', { teamId }).then((r) => r.data),
  setParticipants: (drawId: string, userIds: string[]) =>
    http.put<AdminDraw>(`/secret-santa/draws/${drawId}/participants`, { userIds }).then((r) => r.data),
  shuffle: (drawId: string) => http.post<AdminDraw>(`/secret-santa/draws/${drawId}/shuffle`).then((r) => r.data),
  send: (drawId: string, sendEmail: boolean) =>
    http.post<AdminDraw>(`/secret-santa/draws/${drawId}/send`, { sendEmail }).then((r) => r.data),
  resend: (drawId: string) => http.post<AdminDraw>(`/secret-santa/draws/${drawId}/resend`).then((r) => r.data),
  close: (drawId: string) => http.post<AdminDraw>(`/secret-santa/draws/${drawId}/close`).then((r) => r.data),
  remove: (drawId: string) => http.delete<{ id: string }>(`/secret-santa/draws/${drawId}`).then((r) => r.data),
  confirm: (drawId: string) => http.post<MyDraw>(`/secret-santa/draws/${drawId}/confirm`).then((r) => r.data),
}
