import { API_BASE_PATH } from '@amigurumi/contracts';
import { ApiClientError } from './errors.ts';
import type { ApiRequest, ApiResponse, Transport } from './types.ts';

export interface HttpTransportOptions {
  /** Origin of the API, no trailing path. From `ClientEnv.apiBaseUrl`. */
  baseUrl: string;
  /** Sent as `X-Amigurumi-Client` so the API can apply admin CSRF rules. */
  clientKind: 'mobile' | 'admin';
  fetchImpl?: typeof fetch;
}

function toQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(
      key,
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value),
    );
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Real network transport used for `local` and `staging` modes. */
export function createHttpTransport(options: HttpTransportOptions): Transport {
  const base = options.baseUrl.replace(/\/+$/, '') + API_BASE_PATH;
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  return async (request: ApiRequest): Promise<ApiResponse> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Amigurumi-Client': options.clientKind,
    };
    if (request.body !== undefined) headers['Content-Type'] = 'application/json';
    if (request.accessToken) headers.Authorization = `Bearer ${request.accessToken}`;

    let response: Response;
    try {
      response = await doFetch(base + request.path + toQueryString(request.query), {
        method: request.method.toUpperCase(),
        headers,
        body: request.body === undefined ? undefined : JSON.stringify(request.body),
        // Admin sessions are HttpOnly cookies; readers use the bearer header.
        credentials: request.kind === 'admin' ? 'include' : 'omit',
      });
    } catch {
      throw new ApiClientError({ code: 'network', status: 0 });
    }

    let body: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    return { status: response.status, body };
  };
}
