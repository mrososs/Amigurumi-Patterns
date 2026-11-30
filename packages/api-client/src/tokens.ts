import type { AuthTokens } from '@amigurumi/contracts';

/**
 * Where the reader's tokens live between calls.
 *
 * SECURITY: the default store is memory only. Tokens must never go to localStorage, sessionStorage, IndexedDB or any
 * persisted state. When the native secure-storage plugin exists (Android Keystore), it implements this interface for
 * the refresh token; until then a restart means signing in again. See docs/integration/AUTH-FLOW.md.
 */
export interface TokenStore {
  get(): AuthTokens | null;
  set(tokens: AuthTokens | null): void;
  subscribe(listener: (tokens: AuthTokens | null) => void): () => void;
}

export function createMemoryTokenStore(): TokenStore {
  let current: AuthTokens | null = null;
  const listeners = new Set<(tokens: AuthTokens | null) => void>();
  return {
    get: () => current,
    set(tokens) {
      current = tokens;
      for (const listener of listeners) listener(tokens);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
