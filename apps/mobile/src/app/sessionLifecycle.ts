import type { Router } from 'vue-router';
import type { TokenStore } from '@amigurumi/api-client';
import { handleSessionLost } from '../features/auth/composables/sessionLost.ts';
import type { SecureSession } from '../native/secureSession.ts';
import { forgetUserState, wipeCredentials, type UserStateTargets } from './userState.ts';

export interface SessionLifecycleDeps {
  tokens: TokenStore;
  secure: SecureSession;
}

/** What the app needs to react to; filled in once the router and the stores exist (the API client is created first). */
export interface SessionLifecycleTargets extends UserStateTargets {
  router: Router;
}

/**
 * The two callbacks the API client calls, so the rules live in one place:
 * - `onSessionLost` (refresh token rejected for good): clear credentials, forget the user and every cache, open sign-in once.
 * - `onSignIn` (login or sign-up succeeded, BEFORE the new tokens are stored): when the account differs from the previous
 *   one, forget everything of the previous account first, so no data of account A can reach account B.
 */
export function createSessionLifecycle(deps: SessionLifecycleDeps) {
  let targets: SessionLifecycleTargets | null = null;

  return {
    bind(next: SessionLifecycleTargets): void {
      targets = next;
    },

    onSessionLost(): void {
      void wipeCredentials(deps.tokens, deps.secure);
      const bound = targets;
      if (!bound) return;
      void handleSessionLost(bound.router, bound.session, () => {
        bound.queryClient.clear();
      });
    },

    onSignIn(event: { userId: string; previousUserId: string | null }): void {
      if (!targets) return;
      const previous = targets.session.user?.id ?? event.previousUserId;
      if (previous !== null && previous !== event.userId) forgetUserState(targets);
    },
  };
}

export type SessionLifecycle = ReturnType<typeof createSessionLifecycle>;
