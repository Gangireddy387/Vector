import type { RouteRecordRaw } from 'vue-router'

export const timesheetRoutes: RouteRecordRaw[] = [
  {
    // Your own week. `?week=YYYY-MM-DD` (a Monday) opens a specific week.
    path: 'timesheets',
    name: 'timesheets',
    component: () => import('./pages/MyTimesheetPage.vue'),
    meta: { title: 'Timesheets', requiresFeature: ['timesheets'] },
  },
  {
    // Sheets waiting for you and who has not submitted. Leads, department heads and HR.
    path: 'timesheets/review',
    name: 'timesheets-review',
    component: () => import('./pages/TimesheetReviewPage.vue'),
    meta: { title: 'Review timesheets', requiresFeature: ['timesheets'], mobileBack: true },
  },
]
