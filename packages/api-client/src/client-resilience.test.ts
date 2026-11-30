import { describe, expect, it, vi } from 'vitest';
import type { AuthTokens } from '@amigurumi/contracts';
import {
  ApiClientError,
  createApiClient,
  createHttpTransport,
  createMemoryTokenStore,
  type ApiRequest,
  type Transport,
} from './index.ts';

const NOW = '2026-11-30T12:00:00.000Z';
const ID = '0197a1f0-0000-7000-8000-000000000001';

const tokens = (n: number): AuthTokens => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: NOW,
  refreshToken: `refresh-token-value-${n}-xxxxxxxx`,
  refreshTokenExpiresAt: NOW,
});

const user = {
  id: ID,
  email: 'a@example.com',
  displayName: 'A',
  avatarMediaId: null,
  locale: 'ar',
  status: 'active',
  emailVerifiedAt: null,
  createdAt: NOW,
};

const unauth = { error: { code: 'unauthenticated', message: 'x', requestId: 'r' } };

function storeWith(n: number) {
  const store = createMemoryTokenStore();
  store.set(tokens(n));
  return store;
}

describe('session resilience', () => {
  it('keeps the session when the refresh fails because the network is down', async () => {
    const store = storeWith(1);
    const onSessionLost = vi.fn();
    const client = createApiClient({
      tokens: store,
      onSessionLost,
      transport: (req) =>
        req.operationId === 'refresh'
          ? Promise.reject(new ApiClientError({ code: 'network', status: 0 }))
          : Promise.resolve({ status: 401, body: unauth }),
    });
    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'network' });
    expect(store.get()?.accessToken).toBe('access-1');
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('keeps the session on a server error during refresh', async () => {
    const store = storeWith(1);
    const onSessionLost = vi.fn();
    const client = createApiClient({
      tokens: store,
      onSessionLost,
      transport: (req) =>
        req.operationId === 'refresh'
          ? Promise.resolve({
              status: 503,
              body: { error: { code: 'unavailable', message: 'x', requestId: 'r' } },
            })
          : Promise.resolve({ status: 401, body: unauth }),
    });
    await expect(client.call('getMe')).rejects.toMatchObject({ status: 503 });
    expect(store.get()).not.toBeNull();
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('does not sign out when a concurrent refresh already won (409)', async () => {
    const store = storeWith(1);
    const onSessionLost = vi.fn();
    const client = createApiClient({
      tokens: store,
      onSessionLost,
      transport: (req) =>
        req.operationId === 'refresh'
          ? Promise.resolve({
              status: 409,
              body: { error: { code: 'conflict', message: 'x', requestId: 'r' } },
            })
          : Promise.resolve({ status: 401, body: unauth }),
    });
    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(store.get()?.accessToken).toBe('access-1');
    expect(onSessionLost).not.toHaveBeenCalled();
  });

  it('signs out when the refresh token is rejected for good (401)', async () => {
    const store = storeWith(1);
    const onSessionLost = vi.fn();
    const client = createApiClient({
      tokens: store,
      onSessionLost,
      transport: () => Promise.resolve({ status: 401, body: unauth }),
    });
    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(store.get()).toBeNull();
    expect(onSessionLost).toHaveBeenCalledOnce();
  });
});

describe('raw byte operations', () => {
  it('uploads image bytes with the reader token and parses the JSON answer', async () => {
    const seen: ApiRequest[] = [];
    const transport: Transport = (req) => {
      seen.push(req);
      return Promise.resolve({ status: 200, body: { ...user, avatarMediaId: ID } });
    };
    const client = createApiClient({ transport, tokens: storeWith(1), validateResponses: true });
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const result = await client.callRaw('uploadMyAvatar', { upload: file });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ avatarMediaId: ID });
    expect(seen[0]).toMatchObject({
      method: 'put',
      path: '/me/avatar',
      accessToken: 'access-1',
      rawBody: { contentType: 'image/png' },
    });
  });

  it('downloads bytes as a Blob', async () => {
    const client = createApiClient({
      tokens: storeWith(1),
      transport: (req) =>
        Promise.resolve({
          status: 200,
          body: req.expect === 'blob' ? new Blob(['png'], { type: 'image/png' }) : null,
        }),
    });
    const result = await client.callRaw('getMyAvatar');
    expect(result.blob).toBeInstanceOf(Blob);
  });

  it('turns a JSON error on a raw route into a typed error', async () => {
    const client = createApiClient({
      tokens: storeWith(1),
      transport: () =>
        Promise.resolve({
          status: 415,
          body: { error: { code: 'unsupported_media_type', message: 'x', requestId: 'r' } },
        }),
    });
    await expect(
      client.callRaw('uploadMyAvatar', { upload: new Blob(['x'], { type: 'text/plain' }) }),
    ).rejects.toMatchObject({ code: 'unsupported_media_type' });
  });
});

describe('http transport', () => {
  it('sends raw bytes with their own content type and no JSON encoding', async () => {
    const calls: { init: RequestInit | undefined }[] = [];
    const transport = createHttpTransport({
      baseUrl: 'https://api.example.test',
      clientKind: 'mobile',
      fetchImpl: (_url, init) => {
        calls.push({ init });
        return Promise.resolve(new Response(JSON.stringify(user), { status: 200 }));
      },
    });
    const data = new Blob(['abc'], { type: 'image/webp' });
    await transport({
      operationId: 'uploadMyAvatar',
      method: 'put',
      path: '/me/avatar',
      params: {},
      query: {},
      body: undefined,
      rawBody: { data, contentType: 'image/webp' },
      accessToken: 'tok',
      kind: 'user',
    });
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('image/webp');
    expect(headers.Authorization).toBe('Bearer tok');
    expect(calls[0]?.init?.body).toBe(data);
  });

  it('reports a timeout as a network error', async () => {
    const transport = createHttpTransport({
      baseUrl: 'https://api.example.test',
      clientKind: 'mobile',
      timeoutMs: 20,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    });
    await expect(
      transport({
        operationId: 'getConfig',
        method: 'get',
        path: '/config',
        params: {},
        query: {},
        body: undefined,
        accessToken: null,
        kind: 'public',
      }),
    ).rejects.toMatchObject({ code: 'network' });
  });
});

describe('optional authentication on public routes', () => {
  const detailRequest = { params: { id: ID } } as const;

  it('sends the reader token on getPattern so the server can answer with favorited', async () => {
    const seen: ApiRequest[] = [];
    const client = createApiClient({
      tokens: storeWith(1),
      transport: (req) => {
        seen.push(req);
        return Promise.resolve({
          status: 404,
          body: { error: { code: 'not_found', message: 'x', requestId: 'r' } },
        });
      },
    });
    await client.call('getPattern', detailRequest).catch(() => undefined);
    expect(seen[0]?.accessToken).toBe('access-1');
  });

  it('retries as a guest when the server rejects an expired token, without refreshing', async () => {
    const seen: ApiRequest[] = [];
    const client = createApiClient({
      tokens: storeWith(1),
      transport: (req) => {
        seen.push(req);
        return Promise.resolve(
          req.accessToken
            ? { status: 401, body: unauth }
            : { status: 404, body: { error: { code: 'not_found', message: 'x', requestId: 'r' } } },
        );
      },
    });
    await expect(client.call('getPattern', detailRequest)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(seen.map((r) => [r.operationId, r.accessToken])).toEqual([
      ['getPattern', 'access-1'],
      ['getPattern', null],
    ]);
  });

  it('never attaches a token to other public routes', async () => {
    const seen: ApiRequest[] = [];
    const client = createApiClient({
      tokens: storeWith(1),
      transport: (req) => {
        seen.push(req);
        return Promise.resolve({ status: 200, body: { items: [] } });
      },
    });
    await client.call('listCategories');
    expect(seen[0]?.accessToken).toBeNull();
  });
});

describe('Retry-After', () => {
  it('parses seconds and HTTP dates', async () => {
    const { parseRetryAfter } = await import('./http.ts');
    expect(parseRetryAfter('30')).toBe(30);
    expect(parseRetryAfter('0')).toBe(0);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('garbage')).toBeUndefined();
    const now = Date.parse('2026-12-01T10:00:00Z');
    expect(parseRetryAfter('Tue, 01 Dec 2026 10:01:30 GMT', now)).toBe(90);
  });

  it('surfaces the wait on a 429 error', async () => {
    const client = createApiClient({
      transport: () =>
        Promise.resolve({
          status: 429,
          body: { error: { code: 'rate_limited', message: 'x', requestId: 'r' } },
          retryAfterSeconds: 120,
        }),
    });
    const error = await client
      .call('login', { body: { email: 'a@example.com', password: 'secret-password' } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).retryAfterSeconds).toBe(120);
  });
});
