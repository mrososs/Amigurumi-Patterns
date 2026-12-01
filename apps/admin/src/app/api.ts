import type { App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import {
  createApiClient,
  createApiClientFromEnv,
  isApiClientError,
  provideApiClient,
  type ApiClient,
} from '@amigurumi/api-client';
import { env } from './env.ts';
import { createAdminHttpTransport } from './admin-transport.ts';
import { guardAdminClient } from './session-expiry.ts';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (count, error) =>
          isApiClientError(error) && error.code === 'network' ? count < 1 : false,
      },
    },
  });
}

/**
 * Admin sessions are HttpOnly cookies set by the API (credentials: include), so there is no token store here:
 * the browser, not JavaScript, holds the credential.
 */
export async function installApi(
  app: App,
): Promise<{ client: ApiClient; queryClient: QueryClient }> {
  // A 401 on any admin call mid-session ends the session in the UI (see session-expiry.ts).
  const validateResponses = import.meta.env.DEV;
  const base =
    env.apiMode === 'mock' || !env.apiBaseUrl
      ? await createApiClientFromEnv(env, { clientKind: 'admin', validateResponses })
      : createApiClient({
          transport: createAdminHttpTransport({ baseUrl: env.apiBaseUrl }),
          validateResponses,
        });
  const client = guardAdminClient(base);
  const queryClient = createQueryClient();
  provideApiClient(app, client);
  app.use(VueQueryPlugin, { queryClient });
  return { client, queryClient };
}
