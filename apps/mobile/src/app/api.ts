import type { App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import {
  createApiClientFromEnv,
  createPersistentTokenStore,
  isApiClientError,
  provideApiClient,
  type ApiClient,
  type PersistentTokenStore,
  type TokenStore,
} from '@amigurumi/api-client';
import type { SecureSession } from '../native/secureSession.ts';
import { env } from './env.ts';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) =>
          isApiClientError(error) && error.code === 'network' ? failureCount < 1 : false,
      },
    },
  });
}

/**
 * The reader's tokens. The REFRESH token (and its expiry and owner) goes to the secure session: the Android Keystore in
 * the app, memory on the web (`persistent: false`). The access token is never stored. Never `localStorage`,
 * `sessionStorage`, IndexedDB or Capacitor Preferences (plain text; AGENTS.md).
 */
export function createTokenStore(secure: SecureSession): PersistentTokenStore {
  return createPersistentTokenStore(secure, {
    onPersistError: (operation) => {
      // Fixed text only: never the entry, the tokens or the native error message.
      console.warn(
        `[session] secure storage ${operation} failed; the stored session may be out of date`,
      );
    },
  });
}

/** Creates the API client for the configured mode (mock, local or staging) and installs it with TanStack Query. */
export async function installApi(
  app: App,
  options: {
    tokens: TokenStore;
    onSessionLost: () => void;
    onSignIn: (event: { userId: string; previousUserId: string | null }) => void;
  },
): Promise<{ client: ApiClient; queryClient: QueryClient }> {
  const client = await createApiClientFromEnv(env, {
    clientKind: 'mobile',
    tokens: options.tokens,
    onSessionLost: options.onSessionLost,
    onSignIn: options.onSignIn,
    validateResponses: import.meta.env.DEV,
  });
  const queryClient = createQueryClient();
  provideApiClient(app, client);
  app.use(VueQueryPlugin, { queryClient });
  return { client, queryClient };
}
