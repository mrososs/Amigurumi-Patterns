import type { AuthTokens } from '@amigurumi/contracts';

/** How `hydrate()` of a persistent store ended. Never carries token content. */
export type HydrateOutcome =
  /** Nothing was stored (or storage could not be read: the reader signs in again, nothing is deleted). */
  | 'empty'
  /** A refresh token was restored; the access token must be minted by a refresh. */
  | 'restored'
  /** Something was stored but unusable (corrupt, another version, expired): it was removed. */
  | 'discarded';

/**
 * Where the reader's tokens live between calls.
 *
 * SECURITY: the default store is memory only. Tokens must never go to localStorage, sessionStorage, IndexedDB or
 * Capacitor Preferences (all plain text). A store that survives a restart must keep the REFRESH token in
 * hardware-backed storage (Android Keystore) and nothing else: see `createPersistentTokenStore`. The access token is
 * never persisted. See docs/integration/AUTH-FLOW.md and docs/development/NATIVE-SECURE-SESSION.md.
 *
 * `get` / `set` / `subscribe` are synchronous and stay backward compatible. The optional methods exist on stores that
 * persist; the client and the app call them with `?.` so a memory store needs none of them.
 */
export interface TokenStore {
  get(): AuthTokens | null;
  /**
   * `userId` is passed by sign-in and sign-up (the client knows it from the response); a refresh keeps the owner.
   * `set(null)` forgets the owner too.
   */
  set(tokens: AuthTokens | null, userId?: string): void;
  subscribe(listener: (tokens: AuthTokens | null) => void): () => void;
  /** The account the held pair belongs to, when known. */
  userId?(): string | null;
  /** Loads what is stored (once, before the first request). Nothing else is touched. */
  hydrate?(): Promise<HydrateOutcome>;
  /** Resolves when the latest value is durably written (or removed). Never rejects. */
  flush?(): Promise<void>;
  /**
   * Removes the stored copy NOW and stops persisting until the next sign-in. The pair stays in memory so that one last
   * request (logout, deleteMe) can still be sent. Resolves when the removal finished. Never rejects.
   */
  forget?(): Promise<void>;
}

/** Access token of a pair restored from storage: empty means "mint one with a refresh before the first request". */
const NO_ACCESS_TOKEN = '';

/** A pair rebuilt from a stored refresh token. The empty, already-expired access token makes the client refresh first. */
export function pairFromRefreshToken(
  refreshToken: string,
  refreshTokenExpiresAt: string,
): AuthTokens {
  return {
    accessToken: NO_ACCESS_TOKEN,
    accessTokenExpiresAt: new Date(0).toISOString(),
    refreshToken,
    refreshTokenExpiresAt,
  };
}

/** False for a pair restored from storage that has not been refreshed yet. */
export function hasAccessToken(tokens: AuthTokens | null): boolean {
  return tokens !== null && tokens.accessToken !== NO_ACCESS_TOKEN;
}

export function createMemoryTokenStore(): TokenStore {
  let current: AuthTokens | null = null;
  let owner: string | null = null;
  const listeners = new Set<(tokens: AuthTokens | null) => void>();
  return {
    get: () => current,
    set(tokens, userId) {
      current = tokens;
      owner = tokens === null ? null : (userId ?? owner);
      for (const listener of listeners) listener(tokens);
    },
    userId: () => owner,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
