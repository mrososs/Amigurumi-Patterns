import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { isApiClientError, useApiClient, useApiMutation } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';

export type VerifyState = 'verifying' | 'success' | 'invalid' | 'missing' | 'error';

/** How long the success message stays before the app moves on by itself. */
export const VERIFY_REDIRECT_MS = 2500;

/**
 * Email verification from the emailed link (`/auth/verify-email?token=…`). The page works with or without a
 * session. After a success the signed-in reader's profile is re-read (`getMe`), so the "confirm your email"
 * banner disappears, and the app moves on to the profile (signed in) or the home tab.
 */
export function useVerifyEmail() {
  const route = useRoute();
  const router = useRouter();
  const client = useApiClient();
  const session = useSessionStore();
  const mutation = useApiMutation('verifyEmail');

  const token = computed(() => {
    const raw = route.query.token;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === 'string' ? value.trim() : '';
  });

  const state = ref<VerifyState>('verifying');
  const error = ref<unknown>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const destination = computed(() => (session.isSignedIn ? '/tabs/profile' : '/tabs/home'));

  async function refreshUser(): Promise<void> {
    if (!session.isSignedIn) return;
    try {
      session.setUser(await client.call('getMe'));
    } catch {
      // Not blocking: the profile screen re-reads the user when it opens.
    }
  }

  async function continueOn(): Promise<void> {
    if (timer) clearTimeout(timer);
    await router.replace(destination.value);
  }

  /** Runs the verification. Safe to call again (Retry) after a network or server error. */
  async function verify(): Promise<void> {
    if (mutation.isPending.value || state.value === 'success') return;
    error.value = null;
    if (!token.value) {
      state.value = 'missing';
      return;
    }
    state.value = 'verifying';
    try {
      await mutation.mutateAsync({ body: { token: token.value } });
    } catch (caught) {
      if (
        isApiClientError(caught) &&
        (caught.code === 'validation_failed' || caught.status === 400)
      ) {
        state.value = 'invalid';
      } else {
        error.value = caught;
        state.value = 'error';
      }
      return;
    }
    state.value = 'success';
    await refreshUser();
    timer = setTimeout(() => void continueOn(), VERIFY_REDIRECT_MS);
  }

  onMounted(() => void verify());
  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer);
  });

  return {
    token,
    state,
    error,
    destination,
    verify,
    continueOn,
    signedIn: computed(() => session.isSignedIn),
  };
}
