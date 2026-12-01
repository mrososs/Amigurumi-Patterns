import { createRouter, createWebHistory } from '@ionic/vue-router';
import type { RouteLocationNormalized, RouteRecordRaw, Router } from 'vue-router';
import { useSessionStore } from '../stores/session.ts';
import { usePreferencesStore } from '../stores/preferences.ts';
import { useNative } from '../native/index.ts';
import { installRouteProtection } from './routeProtection.ts';

/**
 * Route table for all 30 designed screens. Overlays (contents sheet, selection toolbar, note editor, voice player,
 * appearance sheet) are components of the reader, not routes. Screen numbers refer to the design canvas (MAR/MEN-nn).
 * `meta.requiresAuth` routes redirect to sign-in with a `redirect` query.
 * `meta.protectContent` routes show pattern instructions: native screenshot protection (Android `FLAG_SECURE`) is
 * acquired before they are entered and released after they are left (see `routeProtection.ts`). Add it to any new
 * route that renders pattern text, quotes or images of instructions; never to screens that do not.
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
        path: 'notes',
        component: () => import('../features/notebook/pages/NotebookPage.vue'),
        meta: { requiresAuth: true },
      }, // My Notebook (not screenshot-protected: the reader's own notes, never pattern text)
      {
        path: 'profile',
        component: () => import('../features/profile/pages/ProfilePage.vue'),
        meta: { requiresAuth: true },
      }, // 28
    ],
  },
  { path: '/search', component: () => import('../features/explore/pages/SearchResultsPage.vue') }, // 11
  { path: '/category/:id', component: () => import('../features/explore/pages/CategoryPage.vue') }, // 12
  {
    path: '/pattern/:id',
    component: () => import('../features/reader/pages/ReaderPage.vue'),
    meta: { protectContent: true },
  }, // 13-19, 21-23 (states and overlays)
  {
    path: '/pattern/:id/notes',
    component: () => import('../features/reader/pages/PatternNotesPage.vue'),
    meta: { requiresAuth: true, protectContent: true },
  }, // 20
  {
    path: '/library/notes',
    component: () => import('../features/library/pages/MyNotesPage.vue'),
    meta: { requiresAuth: true, protectContent: true },
  }, // 25 (quotes pattern text)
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
  // My Notebook: the editor, details and edit screens. `new` outranks `:id` (static segments win).
  {
    path: '/notebook/new',
    component: () => import('../features/notebook/pages/NoteEditorPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/notebook/:id',
    component: () => import('../features/notebook/pages/NoteDetailPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/notebook/:id/edit',
    component: () => import('../features/notebook/pages/NoteEditorPage.vue'),
    meta: { requiresAuth: true },
  },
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

export interface AppRouterOptions {
  /**
   * Settles when the reader is known to be signed in or out (the start-up session restore). Every navigation guard waits
   * for it, so a stored session is never mistaken for "signed out" and the sign-in screen never flashes.
   */
  whenSessionKnown?: Promise<void>;
}

/** The sign-in and onboarding guard. It first waits for the start-up session restore, then decides with the answer. */
export function installNavigationGuard(router: Router, options: AppRouterOptions = {}): void {
  router.beforeEach(async (to: RouteLocationNormalized) => {
    await options.whenSessionKnown;
    return navigationGuard(to, useSessionStore(), usePreferencesStore());
  });
}

export function createAppRouter(options: AppRouterOptions = {}) {
  const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes });

  installNavigationGuard(router, options);
  // After the sign-in guard: a redirected navigation never acquires a scope.
  installRouteProtection(router, useNative().contentProtection);

  return router;
}
