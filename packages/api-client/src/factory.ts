import type { ClientEnv } from '@amigurumi/contracts';
import { createApiClient, type ApiClient, type ApiClientOptions } from './client.ts';
import { createHttpTransport } from './http.ts';
import type { TokenStore } from './tokens.ts';

export interface CreateFromEnvOptions {
  clientKind: 'mobile' | 'admin';
  tokens?: TokenStore;
  onSessionLost?: () => void;
  onSignIn?: ApiClientOptions['onSignIn'];
  /** Validate response bodies against the contract (development and tests). */
  validateResponses?: boolean;
  /** Mock latency in ms. */
  mockLatency?: number;
}

/**
 * The single place that decides which backend the app talks to, from the parsed `ClientEnv`:
 * `mock` → in-browser adapter, `local` / `staging` → HTTP. The mock is imported lazily so real-API
 * builds can tree-shake it away.
 */
export async function createApiClientFromEnv(
  env: ClientEnv,
  options: CreateFromEnvOptions,
): Promise<ApiClient> {
  const common = {
    ...(options.tokens ? { tokens: options.tokens } : {}),
    ...(options.onSessionLost ? { onSessionLost: options.onSessionLost } : {}),
    ...(options.onSignIn ? { onSignIn: options.onSignIn } : {}),
    validateResponses: options.validateResponses ?? false,
  };

  if (env.apiMode === 'mock') {
    const { createMockTransport } = await import('./mock/index.ts');
    return createApiClient({
      ...common,
      transport: createMockTransport({ latency: options.mockLatency ?? 350 }),
    });
  }

  if (!env.apiBaseUrl) throw new Error('apiBaseUrl is required outside mock mode');
  return createApiClient({
    ...common,
    transport: createHttpTransport({ baseUrl: env.apiBaseUrl, clientKind: options.clientKind }),
  });
}
