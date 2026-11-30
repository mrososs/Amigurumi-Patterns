import type { QueryClient } from '@tanstack/vue-query';
import type { Router } from 'vue-router';
import { isApiClientError, type ApiClient } from '@amigurumi/api-client';
import { useAdminSessionStore } from '../stores/session.ts';

/**
 * Operations whose `401` is an expected answer, not an expired session: wrong credentials on sign-in, and the
 * "who am I" check that runs before anyone is signed in.
 */
const EXPECTED_401: ReadonlySet<string> = new Set(['adminLogin', 'adminMe', 'adminLogout']);

type UnauthorizedHandler = () => void;
let handler: UnauthorizedHandler | null = null;

/** Registers what happens when an admin call is answered `401` mid-session. Pass `null` to unregister. */
export function setUnauthorizedHandler(next: UnauthorizedHandler | null): void {
  handler = next;
}

/**
 * Wraps the API client so a `401` on any admin call reaches the registered handler (cookie expired, signed out
 * elsewhere). The original error is still thrown, so the screen that made the call can stop waiting.
 */
export function guardAdminClient(client: ApiClient): ApiClient {
  const notify = (id: string, error: unknown) => {
    if (isApiClientError(error) && error.status === 401 && !EXPECTED_401.has(id)) handler?.();
  };
  const call: ApiClient['call'] = async (id, ...args) => {
    try {
      return await client.call(id, ...args);
    } catch (error) {
      notify(id, error);
      throw error;
    }
  };
  const callRaw: ApiClient['callRaw'] = async (id, input) => {
    try {
      return await client.callRaw(id, input);
    } catch (error) {
      notify(id, error);
      throw error;
    }
  };
  return { call, callRaw, tokens: client.tokens };
}

/**
 * Signs the dashboard out locally and sends the person to the login page with a "session expired" notice and the
 * page they were on. It acts once per expiry: while signed out (or already on the login page) further `401`s from
 * requests that were still in flight are ignored, so there is no redirect loop.
 */
export function createSessionExpiryHandler(router: Router, queryClient: QueryClient): () => void {
  let redirecting = false;
  return () => {
    const session = useAdminSessionStore();
    if (!session.isSignedIn || redirecting) return;
    redirecting = true;
    const here = router.currentRoute.value;
    session.setAdmin(null);
    void queryClient.cancelQueries();
    queryClient.clear();
    const target =
      here.path === '/login'
        ? Promise.resolve()
        : router.replace({ path: '/login', query: { redirect: here.fullPath, expired: '1' } });
    void target.finally(() => {
      redirecting = false;
    });
  };
}
