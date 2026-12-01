import type { RouteLocationNormalized, Router } from 'vue-router';
import type { ContentProtection, ProtectionLease } from '../native/contentProtection.ts';

declare module 'vue-router' {
  interface RouteMeta {
    /** Sign-in is needed (see `navigationGuard`). */
    requiresAuth?: boolean;
    /** The screen shows pattern instructions: native screenshot protection must be on before it is first painted. */
    protectContent?: boolean;
  }
}

export const ROUTE_SCOPE = 'route';

export function isProtectedRoute(route: Pick<RouteLocationNormalized, 'matched'>): boolean {
  return route.matched.some((record) => record.meta.protectContent === true);
}

/**
 * Keeps the `route` content-protection scope in step with the router.
 *
 * - `beforeEach` (after the sign-in guard, so a redirected navigation never gets here): when the destination is
 *   protected it acquires the scope and WAITS until the native flag is confirmed, so protection is on before the
 *   destination is painted. It never blocks navigation: if native protection fails, the destination renders its
 *   fail-closed error state instead of the article.
 * - `afterEach` / `onError`: after the router settled, hold exactly one lease when the CURRENT route is protected and none
 *   otherwise. A navigation that was superseded by a newer one is ignored (the newer one settles it), so rapid
 *   protected/unprotected navigation, redirects and failed navigations cannot leak a scope or drop one.
 *
 * Between two protected routes the lease is acquired before the old one is released, and the service debounces the
 * native clear, so protection is never dropped in between.
 */
export function installRouteProtection(router: Router, service: ContentProtection): () => void {
  let leases: ProtectionLease[] = [];
  let latest: RouteLocationNormalized | null = null;

  function releaseExcept(keep: number): void {
    const kept = leases.slice(leases.length - keep);
    for (const lease of leases.slice(0, leases.length - keep)) lease();
    leases = kept;
  }

  function reconcile(): void {
    if (isProtectedRoute(router.currentRoute.value)) {
      // Normally the guard already holds it; this covers a route that became current without passing the guard.
      if (leases.length === 0) leases.push(service.acquire(ROUTE_SCOPE));
      releaseExcept(1);
    } else {
      releaseExcept(0);
    }
  }

  const removeBefore = router.beforeEach(async (to) => {
    latest = to;
    if (!isProtectedRoute(to)) return;
    const lease = service.acquire(ROUTE_SCOPE);
    leases.push(lease);
    await lease.ready;
  });

  const removeAfter = router.afterEach((to, _from, failure) => {
    if (failure && to !== latest) return;
    reconcile();
  });

  const removeError = router.onError(reconcile);

  return () => {
    removeBefore();
    removeAfter();
    removeError();
    releaseExcept(0);
  };
}
