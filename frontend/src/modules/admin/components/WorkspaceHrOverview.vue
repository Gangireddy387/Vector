<script setup lang="ts">
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  KeyRound,
  MapPin,
  Minus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-vue-next'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/modules/auth/auth.store'

const auth = useAuthStore()
const isOrgAdmin = computed(() => auth.isOrganizationAdmin)

const ACTIONS = [
  {
    title: 'Team attendance register',
    description: 'See who is in, away, or late each day, edit records, and inspect punch GPS & IP.',
    to: '/attendance/team?tab=register',
    icon: Users,
    iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    badge: 'Daily view',
    footnote: 'GPS & IP visible to Org Admin only',
    footnoteIcon: MapPin,
  },
  {
    title: 'Late arrival, leave & correction requests',
    description: 'Approve late arrival reasons, leave, and time corrections. Approved leave is written onto attendance for payroll.',
    to: '/attendance/team?tab=leave',
    icon: ClipboardCheck,
    iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    badge: 'Org Admin & HR',
    footnote: 'Org Admin can approve their own late request',
    footnoteIcon: ShieldCheck,
  },
  {
    title: 'Timesheet reviews',
    description: 'Review submitted weekly timesheets, approve or request changes, and nudge pending members.',
    to: '/timesheets/review',
    icon: Clock,
    iconBg: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    badge: 'Weekly',
  },
  {
    title: 'Holidays & calendar',
    description: 'Import public holidays by country or upload Excel, PDF, ODT, or CSV files. Manage optional holidays.',
    to: '/attendance/hr?tab=holidays',
    icon: CalendarDays,
    iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    badge: 'Org Admin & HR',
  },
  {
    title: 'Shift & timesheet rules',
    description: 'Configure shift start, grace minutes, full/half-day hours, weekly offs, overtime, and deadlines.',
    to: '/attendance/hr?tab=rules',
    icon: SlidersHorizontal,
    iconBg: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    badge: 'Org Admin & HR',
  },
  {
    title: 'Payroll & exports',
    description: 'Close or reopen attendance months and export payroll summaries in CSV, Excel, Word, or API JSON.',
    to: '/attendance/hr?tab=payroll',
    icon: FileSpreadsheet,
    iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    badge: 'Org Admin & HR',
  },
]

const PERMISSIONS = [
  { action: 'View punch GPS location & IP address', admin: true, hr: false, lead: false, member: false },
  { action: 'Self-approve own late arrival request', admin: true, hr: false, lead: false, member: false },
  { action: "Approve / reject team's late arrival requests & add to timesheet", admin: true, hr: true, lead: false, member: false },
  { action: 'Manage shift rules, holidays, payroll close & exports', admin: true, hr: true, lead: false, member: false },
  { action: 'Review team timesheets, leave & time correction requests', admin: true, hr: true, lead: true, member: false },
  { action: 'Punch in/out, ask for leave, submit late reasons & weekly timesheets', admin: true, hr: true, lead: true, member: true },
]
</script>

<template>
  <div class="space-y-5">
    <!-- Hero summary banner -->
    <section
      class="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-br from-primary/[0.07] via-card to-card p-5 shadow-xs"
    >
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-start gap-3.5">
          <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <ShieldCheck class="size-5" aria-hidden="true" />
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-base font-semibold tracking-tight">Attendance, Timesheets &amp; HR</h2>
              <Badge
                :variant="isOrgAdmin ? 'default' : 'secondary'"
                class="gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              >
                <Sparkles class="size-3" aria-hidden="true" />
                {{ isOrgAdmin ? 'Organization Admin · Full access' : 'HR permission (workspace.hr)' }}
              </Badge>
            </div>
            <p class="max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Manage daily attendance, late arrival approvals, weekly timesheets, holidays, and payroll exports from one place.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" class="shrink-0 gap-1.5 rounded-xl pointer-coarse:h-10" as-child>
          <RouterLink to="/admin/workspace?tab=roles">
            <KeyRound class="size-3.5" aria-hidden="true" /> Manage HR roles
          </RouterLink>
        </Button>
      </div>
    </section>

    <!-- Action cards grid -->
    <section aria-label="HR and Attendance shortcuts" class="grid gap-3.5 sm:grid-cols-2">
      <RouterLink
        v-for="item in ACTIONS"
        :key="item.to"
        :to="item.to"
        class="group relative flex flex-col justify-between gap-4 rounded-2xl border border-border/70 bg-card p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md"
      >
        <div class="space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <div :class="['flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105', item.iconBg]">
                <component :is="item.icon" class="size-5" aria-hidden="true" />
              </div>
              <h3 class="text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
                {{ item.title }}
              </h3>
            </div>
            <Badge variant="outline" class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {{ item.badge }}
            </Badge>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            {{ item.description }}
          </p>
        </div>

        <div class="flex items-center justify-between gap-2 border-t border-border/50 pt-3">
          <span
            v-if="item.footnote"
            class="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
          >
            <component :is="item.footnoteIcon" class="size-3.5 text-primary/70" aria-hidden="true" />
            {{ item.footnote }}
          </span>
          <span v-else class="text-[11px] text-muted-foreground/70">Open module</span>
          <span class="inline-flex items-center gap-1 rounded-lg bg-primary/8 px-2.5 py-1 text-xs font-medium text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            Open
            <ArrowUpRight class="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
          </span>
        </div>
      </RouterLink>
    </section>

    <!-- Modern Role Permissions Matrix -->
    <section class="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
      <div class="border-b border-border/60 bg-muted/25 px-5 py-3.5">
        <h3 class="text-sm font-semibold tracking-tight">Who can do what</h3>
        <p class="text-xs text-muted-foreground">Role permissions across Attendance, Timesheets, and Payroll.</p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[34rem] text-left text-xs">
          <thead>
            <tr class="border-b border-border/60 bg-muted/10 text-muted-foreground">
              <th class="py-3 pr-4 pl-5 font-medium">Action</th>
              <th class="px-3 py-3 text-center font-medium">
                <span class="inline-flex rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">Org Admin</span>
              </th>
              <th class="px-3 py-3 text-center font-medium">
                <span class="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground">HR</span>
              </th>
              <th class="px-3 py-3 text-center font-medium">
                <span class="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground">Lead / Head</span>
              </th>
              <th class="px-3 py-3 pr-5 text-center font-medium">
                <span class="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground">Member</span>
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/50">
            <tr v-for="row in PERMISSIONS" :key="row.action" class="transition-colors hover:bg-muted/20">
              <td class="py-3 pr-4 pl-5 font-medium text-foreground/90">{{ row.action }}</td>
              <td class="px-3 py-3 text-center">
                <span
                  v-if="row.admin"
                  class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  aria-label="Allowed"
                >
                  <Check class="size-3.5 stroke-[2.5]" />
                </span>
                <span v-else class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-muted/50 text-muted-foreground/50" aria-label="Not allowed">
                  <Minus class="size-3" />
                </span>
              </td>
              <td class="px-3 py-3 text-center">
                <span
                  v-if="row.hr"
                  class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  aria-label="Allowed"
                >
                  <Check class="size-3.5 stroke-[2.5]" />
                </span>
                <span v-else class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-muted/50 text-muted-foreground/50" aria-label="Not allowed">
                  <Minus class="size-3" />
                </span>
              </td>
              <td class="px-3 py-3 text-center">
                <span
                  v-if="row.lead"
                  class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  aria-label="Allowed"
                >
                  <Check class="size-3.5 stroke-[2.5]" />
                </span>
                <span v-else class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-muted/50 text-muted-foreground/50" aria-label="Not allowed">
                  <Minus class="size-3" />
                </span>
              </td>
              <td class="px-3 py-3 pr-5 text-center">
                <span
                  v-if="row.member"
                  class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  aria-label="Allowed"
                >
                  <Check class="size-3.5 stroke-[2.5]" />
                </span>
                <span v-else class="mx-auto inline-flex size-6 items-center justify-center rounded-full bg-muted/50 text-muted-foreground/50" aria-label="Not allowed">
                  <Minus class="size-3" />
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
