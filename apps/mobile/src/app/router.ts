import { createRouter, createWebHistory } from '@ionic/vue-router';
import type { RouteLocationNormalized, RouteRecordRaw } from 'vue-router';
import { useSessionStore } from '../stores/session.ts';
import { usePreferencesStore } from '../stores/preferences.ts';

/**
 * Route table for all 30 designed screens. Overlays (contents sheet, selection toolbar, note editor, voice player,
 * appearance sheet) are components of the reader, not routes. Screen numbers refer to the design canvas (MAR/MEN-nn).
 * `meta.requiresAuth` routes redirect to sign-in with a `redirect` query.
 */
export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/splash' },
  { path: '/splash', component: () => import('../features/onboarding/pages/SplashPage.vue') }, // 01
  {
    path: '/onboarding/:step(1|2|3)',
    component: () => import('../features/onboarding/pages/OnboardingPage.vue'),
  }, // 02-04
  { path: '/auth/login', component: () => import('../features/auth/pages/LoginPage.vue') }, // 05
  { path: '/auth/register', component: () => import('../features/auth/pages/RegisterPage.vue') }, // 06
  {
    path: '/auth/forgot',
    component: () => import('../features/auth/pages/ForgotPasswordPage.vue'),
  }, // 07
  { path: '/auth/reset', component: () => import('../features/auth/pages/ResetPasswordPage.vue') }, // 08
  // Public: opened from the emailed link, with or without a session.
  {
    path: '/auth/verify-email',
    component: () => import('../features/auth/pages/VerifyEmailPage.vue'),
  },
  {
    path: '/tabs/',
    component: () => import('../shared/layout/TabsPage.vue'),
    children: [
      { path: '', redirect: '/tabs/home' },
      { path: 'home', component: () => import('../features/home/pages/HomePage.vue') }, // 09
      { path: 'explore', component: () => import('../features/explore/pages/ExplorePage.vue') }, // 10
      {
        path: 'library',
        component: () => import('../features/library/pages/LibraryPage.vue'),
        meta: { requiresAuth: true },
      }, // 24
      {
        path: 'profile',
        component: () => import('../features/profile/pages/ProfilePage.vue'),
        meta: { requiresAuth: true },
      }, // 28
    ],
  },
  { path: '/search', component: () => import('../features/explore/pages/SearchResultsPage.vue') }, // 11
  { path: '/category/:id', component: () => import('../features/explore/pages/CategoryPage.vue') }, // 12
  { path: '/pattern/:id', component: () => import('../features/reader/pages/ReaderPage.vue') }, // 13-19, 21-23 (states and overlays)
  {
    path: '/pattern/:id/notes',
    component: () => import('../features/reader/pages/PatternNotesPage.vue'),
    meta: { requiresAuth: true },
  }, // 20
  {
    path: '/library/notes',
    component: () => import('../features/library/pages/MyNotesPage.vue'),
    meta: { requiresAuth: true },
  }, // 25
  {
    path: '/reminders',
    component: () => import('../features/library/pages/RemindersPage.vue'),
    meta: { requiresAuth: true },
  }, // 26
  {
    path: '/notifications',
    component: () => import('../features/notifications/pages/NotificationsPage.vue'),
    meta: { requiresAuth: true },
  }, // 27
  {
    path: '/profile/edit',
    component: () => import('../features/profile/pages/EditProfilePage.vue'),
    meta: { requiresAuth: true },
  }, // 29
  { path: '/settings', component: () => import('../features/profile/pages/SettingsPage.vue') }, // 30
  { path: '/:pathMatch(.*)*', redirect: '/tabs/home' },
];

/** Where a navigation may go: first-run readers see the splash, protected routes ask for sign-in. */
export function navigationGuard(
  to: RouteLocationNormalized,
  session: { isSignedIn: boolean },
  preferences: { onboardingSeen: boolean },
): true | string | { path: string; query: { redirect: string } } {
  if (to.path === '/splash' || to.path.startsWith('/auth/')) return true;

  if (!preferences.onboardingSeen && !to.path.startsWith('/onboarding/')) return '/splash';

  if (to.meta.requiresAuth === true && !session.isSignedIn) {
    return { path: '/auth/login', query: { redirect: to.fullPath } };
  }
  return true;
}

export function createAppRouter() {
  const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes });

  router.beforeEach((to: RouteLocationNormalized) =>
    navigationGuard(to, useSessionStore(), usePreferencesStore()),
  );

  return router;
}
