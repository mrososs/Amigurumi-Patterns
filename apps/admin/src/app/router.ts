import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
} from 'vue-router';
import type { ApiClient } from '@amigurumi/api-client';
import type { AdminRole } from '@amigurumi/contracts';
import { useAdminSessionStore } from '../stores/session.ts';

declare module 'vue-router' {
  interface RouteMeta {
    /** Sign-in required. Default true for everything under the layout. */
    public?: boolean;
    /** Admin roles allowed. Omitted means any role. The API enforces the same rule. */
    roles?: readonly AdminRole[];
    /** Message key (adminShell.nav.*) used for the page title and navigation. */
    titleKey?: string;
  }
}

const editors = ['owner', 'editor'] as const;

/** Screen numbers refer to the design canvas (DAR/DEN-nn). Publish and delete confirmations are dialogs, not routes. */
export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    component: () => import('../features/auth/pages/LoginPage.vue'),
    meta: { public: true },
  }, // 01
  {
    path: '/',
    component: () => import('../shared/layout/AdminLayout.vue'),
    children: [
      { path: '', redirect: '/overview' },
      {
        path: 'overview',
        component: () => import('../features/overview/pages/OverviewPage.vue'),
        meta: { titleKey: 'overview' },
      }, // 02
      {
        path: 'patterns',
        component: () => import('../features/patterns/pages/PatternsPage.vue'),
        meta: { titleKey: 'patterns' },
      }, // 03, 03b
      {
        path: 'patterns/new',
        component: () => import('../features/editor/pages/EditorPage.vue'),
        meta: { roles: editors, titleKey: 'patterns' },
      }, // 04
      {
        path: 'patterns/:id/edit',
        component: () => import('../features/editor/pages/EditorPage.vue'),
        meta: { roles: editors, titleKey: 'patterns' },
      }, // 04, 04b
      {
        path: 'patterns/:id/preview',
        component: () => import('../features/editor/pages/PreviewPage.vue'),
        meta: { titleKey: 'patterns' },
      }, // 05
      {
        path: 'categories',
        component: () => import('../features/categories/pages/CategoriesPage.vue'),
        meta: { titleKey: 'categories' },
      }, // 06
      {
        path: 'media',
        component: () => import('../features/media/pages/MediaPage.vue'),
        meta: { titleKey: 'media' },
      }, // 07
      {
        path: 'users',
        component: () => import('../features/users/pages/UsersPage.vue'),
        meta: { titleKey: 'users' },
      }, // 08
      {
        path: 'notifications',
        component: () => import('../features/notifications/pages/NotificationsPage.vue'),
        meta: { titleKey: 'notifications' },
      }, // 09
      {
        path: 'analytics',
        component: () => import('../features/analytics/pages/AnalyticsPage.vue'),
        meta: { roles: ['owner', 'analyst'], titleKey: 'analytics' },
      }, // 10
      {
        path: 'advertising',
        component: () => import('../features/advertising/pages/AdvertisingPage.vue'),
        meta: { titleKey: 'advertising' },
      }, // 11
      {
        path: 'settings',
        component: () => import('../features/settings/pages/SettingsPage.vue'),
        meta: { titleKey: 'settings' },
      }, // 12
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/overview' },
];

/**
 * Decides which screen to show: sign-in, role restrictions, and where to send people who cannot see a page.
 * These are not security checks: the API enforces the same rules on every request.
 */
export function installAuthGuard(router: Router, client: ApiClient): void {
  router.beforeEach(async (to) => {
    const session = useAdminSessionStore();
    if (!session.restored) await session.restore(client);

    if (to.meta.public) return session.isSignedIn ? '/overview' : true;
    if (!session.isSignedIn) return { path: '/login', query: { redirect: to.fullPath } };

    const allowed = to.meta.roles;
    if (allowed && session.role && !allowed.includes(session.role)) return '/overview';
    return true;
  });
}

export function createAppRouter(
  client: ApiClient,
  history: RouterHistory = createWebHistory(import.meta.env.BASE_URL),
) {
  const router = createRouter({ history, routes });
  installAuthGuard(router, client);
  return router;
}
