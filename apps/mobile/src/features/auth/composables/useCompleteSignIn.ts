import { useRoute, useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import type { User } from '@amigurumi/contracts';
import { forgetUserState } from '../../../app/userState.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSessionStore } from '../../../stores/session.ts';

/**
 * Only in-app paths may be used as a post-login destination. Anything that could leave the app
 * (absolute URLs, `//host`, backslashes) or loop back into the auth screens is ignored.
 */
export function safeRedirect(raw: unknown): string | null {
  const value: unknown = Array.isArray(raw) ? (raw[0] as unknown) : raw;
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (value.startsWith('/auth/') || value.startsWith('/splash')) return null;
  return value;
}

/**
 * Shared tail of sign-in and sign-up: remember the user, mark onboarding as seen (an account holder has
 * obviously passed it) and go where the reader was headed (`?redirect=`) or to the home tab.
 *
 * A DIFFERENT account than the one the app still holds (signed in as A, now B) first drops everything of A: the session
 * user, every cached answer and, through the stores that watch the session user, notes, drafts and queued writes. The API
 * client does this too, before it stores the new tokens (`onSignIn`); this is the same rule applied where the user is set,
 * so it holds even when no client hook is installed.
 */
export function useCompleteSignIn() {
  const session = useSessionStore();
  const preferences = usePreferencesStore();
  const router = useRouter();
  const route = useRoute();
  const queryClient = useQueryClient();

  return async function completeSignIn(user: User): Promise<void> {
    if (session.user !== null && session.user.id !== user.id) {
      forgetUserState({ session, queryClient });
    }
    session.setUser(user);
    preferences.markOnboardingSeen();
    await router.replace(safeRedirect(route.query.redirect) ?? '/tabs/home');
  };
}
