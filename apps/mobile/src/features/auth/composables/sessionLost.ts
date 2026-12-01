import type { Router } from 'vue-router';
import type { User } from '@amigurumi/contracts';
import { safeRedirect } from './useCompleteSignIn.ts';

/** `?reason=` value that makes the sign-in screen explain why the reader is back there. */
export const SESSION_EXPIRED_REASON = 'session-expired';

/**
 * Called by the API client when the refresh token is rejected for good. Forgets the user and every cached private
 * answer (so the next account never sees them), then opens sign-in with a notice and with `redirect` set to the
 * screen the reader was on, so signing in brings them back.
 */
export async function handleSessionLost(
  router: Router,
  session: { setUser(user: User | null): void },
  clearCache: () => void,
): Promise<void> {
  session.setUser(null);
  clearCache();
  // At start-up the router has not entered any screen yet (`/`): there is nowhere to come back to.
  const here = safeRedirect(router.currentRoute.value.fullPath);
  const redirect = here === '/' ? null : here;
  await router.replace({
    path: '/auth/login',
    query: { reason: SESSION_EXPIRED_REASON, ...(redirect ? { redirect } : {}) },
  });
}
