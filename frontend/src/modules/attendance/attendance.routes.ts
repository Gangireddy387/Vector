import type { RouteRecordRaw } from 'vue-router'

export const attendanceRoutes: RouteRecordRaw[] = [
  {
    path: 'attendance',
    name: 'attendance',
    component: () => import('./pages/MyAttendancePage.vue'),
    meta: { title: 'Attendance', requiresFeature: ['attendance'] },
  },
  {
    // Register of the people you review, and their correction requests. Leads, department heads and HR.
    path: 'attendance/team',
    name: 'attendance-team',
    component: () => import('./pages/TeamAttendancePage.vue'),
    meta: { title: 'Team attendance', requiresFeature: ['attendance'], mobileBack: true },
  },
  {
    // Month close, payroll export, working rules and holidays. HR only (the page and the API both enforce it).
    path: 'attendance/hr',
    name: 'attendance-hr',
    component: () => import('./pages/AttendanceHrPage.vue'),
    meta: { title: 'Attendance for payroll', mobileBack: true },
  },
]
