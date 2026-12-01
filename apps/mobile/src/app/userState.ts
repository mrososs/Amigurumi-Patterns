import type { QueryClient } from '@tanstack/vue-query';
import type { TokenStore } from '@amigurumi/api-client';
import type { User } from '@amigurumi/contracts';
import type { SecureSession } from '../native/secureSession.ts';

/** Where a reader's data lives in memory: the session store (and, through its watchers, every per-account store) and the query cache. */
export interface UserStateTargets {
  session: { readonly user: User | null; setUser(user: User | null): void };
  queryClient: Pick<QueryClient, 'clear'>;
}

/**
 * Forgets everything that belongs to the signed-in reader, in memory.
 *
 * Setting the session user to `null` is the one signal the per-account stores already listen to (notebook notes, drafts and
 * write queue, favourites, the shared write queue for notes and highlights, reading-preference sync), so all of them clear
 * through their own watchers. Cached server answers (annotations, library, profile, notifications...) go with the query
 * cache. Sign-out, account deletion, session loss and an account switch all use this, so they cannot drift apart.
 */
export function forgetUserState(targets: UserStateTargets): void {
  targets.session.setUser(null);
  targets.queryClient.clear();
}

/**
 * Removes every stored credential: the token pair (memory and the stored copy) and, as a belt and braces step, the whole
 * secure storage file and its Keystore key. Never throws: if storage is unavailable there is nothing left to remove.
 */
export async function wipeCredentials(tokens: TokenStore, secure: SecureSession): Promise<void> {
  tokens.set(null);
  await tokens.flush?.();
  try {
    await secure.clear();
  } catch {
    // storage unavailable: the entry could not have been read either
  }
}
