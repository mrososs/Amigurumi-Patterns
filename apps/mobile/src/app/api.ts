import type { App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import {
  createApiClientFromEnv,
  createMemoryTokenStore,
  isApiClientError,
  provideApiClient,
  type ApiClient,
} from '@amigurumi/api-client';
import { env } from './env.ts';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) =>
          isApiClientError(error) && error.code === 'network' ? failureCount < 2 : false,
      },
    },
  });
}

/** Creates the API client for the configured mode (mock, local or staging) and installs it with TanStack Query. */
export async function installApi(
  app: App,
  options: { onSessionLost: () => void },
): Promise<{ client: ApiClient; queryClient: QueryClient }> {
  const client = await createApiClientFromEnv(env, {
    clientKind: 'mobile',
    // memory only: tokens are never persisted in the browser
    tokens: createMemoryTokenStore(),
    onSessionLost: options.onSessionLost,
    validateResponses: import.meta.env.DEV,
  });
  const queryClient = createQueryClient();
  provideApiClient(app, client);
  app.use(VueQueryPlugin, { queryClient });
  return { client, queryClient };
}
