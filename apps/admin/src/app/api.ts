import type { App } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import {
  createApiClientFromEnv,
  isApiClientError,
  provideApiClient,
  type ApiClient,
} from '@amigurumi/api-client';
import { env } from './env.ts';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (count, error) =>
          isApiClientError(error) && error.code === 'network' ? count < 2 : false,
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
  const client = await createApiClientFromEnv(env, {
    clientKind: 'admin',
    validateResponses: import.meta.env.DEV,
  });
  const queryClient = createQueryClient();
  provideApiClient(app, client);
  app.use(VueQueryPlugin, { queryClient });
  return { client, queryClient };
}
