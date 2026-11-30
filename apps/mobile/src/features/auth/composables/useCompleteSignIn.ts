import { useRoute, useRouter } from 'vue-router';
import type { User } from '@amigurumi/contracts';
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
 */
export function useCompleteSignIn() {
  const session = useSessionStore();
  const preferences = usePreferencesStore();
  const router = useRouter();
  const route = useRoute();

  return async function completeSignIn(user: User): Promise<void> {
    session.setUser(user);
    preferences.markOnboardingSeen();
    await router.replace(safeRedirect(route.query.redirect) ?? '/tabs/home');
  };
}
