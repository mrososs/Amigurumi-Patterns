import { useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import { useApiClient, useApiMutation } from '@amigurumi/api-client';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';

/**
 * Ending a session: sign out (revokes the refresh token, then clears memory) and delete account (removes the
 * account and every private record). Both always leave the app signed out and drop cached private data.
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

  function forgetSession(): void {
    client.tokens.set(null);
    session.setUser(null);
    queryClient.clear();
  }

  async function signOut(): Promise<void> {
    const refreshToken = client.tokens.get()?.refreshToken;
    try {
      if (refreshToken) await logout.mutateAsync({ body: { refreshToken } });
    } catch {
      // The server could not be reached: the device still signs out locally.
    }
    forgetSession();
    toast(t('profile.settings.signedOut'));
    await router.replace('/auth/login');
  }

  /** Resolves `true` when the account is gone. On failure the reader stays signed in and sees the error. */
  async function deleteAccount(): Promise<boolean> {
    try {
      await deleteMe.mutateAsync({});
    } catch {
      toast(t('errors.unknown'), 'error');
      return false;
    }
    forgetSession();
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
