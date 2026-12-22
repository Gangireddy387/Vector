import type { RouteRecordRaw } from 'vue-router'

export const secretSantaRoutes: RouteRecordRaw[] = [
  {
    path: 'secret-santa',
    name: 'secret-santa',
    component: () => import('./pages/SecretSantaPage.vue'),
    meta: { title: 'Secret Santa', mobileBack: true },
  },
]
