import { useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import { useApiClient, useApiMutation } from '@amigurumi/api-client';
import { forgetUserState, wipeCredentials } from '../../../app/userState.ts';
import { useNative } from '../../../native/index.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';

/**
 * Ending a session: sign out (revokes the refresh token) and delete account (removes the account and every private
 * record). Both always leave the app signed out and drop cached private data, in this order:
 *
 * 1. the STORED refresh token is removed first (`tokens.forget`), even if the network call then fails, so nothing can bring
 *    the old session back after the app is closed;
 * 2. the server call, best effort for sign-out;
 * 3. memory: tokens, secure storage file, then the session user and every user-scoped cache (the same path as session loss
 *    and account switching), then navigation.
 */
export function useAccountActions() {
  const client = useApiClient();
  const session = useSessionStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useLocale();
  const logout = useApiMutation('logout');
  const deleteMe = useApiMutation('deleteMe');

  async function forgetSession(): Promise<void> {
    await wipeCredentials(client.tokens, useNative().secureSession);
    forgetUserState({ session, queryClient });
  }

  async function signOut(): Promise<void> {
    const refreshToken = client.tokens.get()?.refreshToken;
    await client.tokens.forget?.();
    try {
      if (refreshToken) await logout.mutateAsync({ body: { refreshToken } });
    } catch {
      // The server could not be reached: the device still signs out locally.
    }
    await forgetSession();
    toast(t('profile.settings.signedOut'));
    await router.replace('/auth/login');
  }

  /** Resolves `true` when the account is gone. On failure the reader stays signed in and sees the error. */
  async function deleteAccount(): Promise<boolean> {
    await client.tokens.forget?.();
    try {
      await deleteMe.mutateAsync({});
    } catch {
      // The account still exists and the reader is still signed in here: keep the session across a restart too.
      const held = client.tokens.get();
      const owner = client.tokens.userId?.();
      if (held && owner) client.tokens.set(held, owner);
      toast(t('errors.unknown'), 'error');
      return false;
    }
    await forgetSession();
    toast(t('profile.settings.delete.done'));
    await router.replace('/tabs/home');
    return true;
  }

  return {
    signOut,
    deleteAccount,
    signingOut: logout.isPending,
    deleting: deleteMe.isPending,
  };
}
