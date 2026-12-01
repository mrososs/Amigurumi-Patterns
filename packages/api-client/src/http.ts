import { API_BASE_PATH } from '@amigurumi/contracts';
import { ApiClientError } from './errors.ts';
import type { ApiRequest, ApiResponse, Transport } from './types.ts';

export interface HttpTransportOptions {
  /** Origin of the API, no trailing path. From `ClientEnv.apiBaseUrl`. */
  baseUrl: string;
  /** Sent as `X-Amigurumi-Client` so the API can apply admin CSRF rules. */
  clientKind: 'mobile' | 'admin';
  /** Give up on a request after this many milliseconds (reported as a `network` error). Default 20 s. */
  timeoutMs?: number;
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

/** `Retry-After` is either a number of seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - now) / 1000));
}

function retryAfter(seconds: number | undefined): { retryAfterSeconds?: number } {
  return seconds === undefined ? {} : { retryAfterSeconds: seconds };
}

/** Real network transport used for `local` and `staging` modes. */
export function createHttpTransport(options: HttpTransportOptions): Transport {
  const base = options.baseUrl.replace(/\/+$/, '') + API_BASE_PATH;
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? 20_000;

  return async (request: ApiRequest): Promise<ApiResponse> => {
    const headers: Record<string, string> = {
      Accept: request.expect === 'blob' ? 'image/*, application/json' : 'application/json',
      'X-Amigurumi-Client': options.clientKind,
    };
    let body: BodyInit | undefined;
    if (request.rawBody) {
      headers['Content-Type'] = request.rawBody.contentType;
      body = request.rawBody.data;
    } else if (request.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(request.body);
    }
    if (request.accessToken) headers.Authorization = `Bearer ${request.accessToken}`;

    let response: Response;
    try {
      response = await doFetch(base + request.path + toQueryString(request.query), {
        method: request.method.toUpperCase(),
        headers,
        ...(body === undefined ? {} : { body }),
        // Admin sessions are HttpOnly cookies; readers use the bearer header.
        credentials: request.kind === 'admin' ? 'include' : 'omit',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ApiClientError({ code: 'network', status: 0 });
    }

    const contentType = response.headers.get('content-type');
    const retryAfterSeconds = parseRetryAfter(response.headers.get('retry-after'));
    if (request.expect === 'blob' && response.ok && !contentType?.includes('json')) {
      return {
        status: response.status,
        body: await response.blob(),
        contentType,
        ...retryAfter(retryAfterSeconds),
      };
    }

    let parsed: unknown = null;
    try {
      const text = await response.text();
      if (text) parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed, contentType, ...retryAfter(retryAfterSeconds) };
  };
}
