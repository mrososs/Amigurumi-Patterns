import { describe, expect, it, vi } from 'vitest';
import type { AuthTokens } from '@amigurumi/contracts';
import {
  createApiClient,
  createMemoryTokenStore,
  isApiClientError,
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

function errorBody(code: string) {
  return { error: { code, message: code, requestId: 'req_1' } };
}

describe('api client', () => {
  it('builds the path from params and sends the bearer token on reader routes', async () => {
    const seen: ApiRequest[] = [];
    const transport: Transport = (req) => {
      seen.push(req);
      return Promise.resolve({ status: 200, body: { ok: true } });
    };
    const store = createMemoryTokenStore();
    store.set(tokens(1));
    const client = createApiClient({ transport, tokens: store });
    await client.call('removeFavorite', { params: { patternId: ID } });
    expect(seen[0]).toMatchObject({
      method: 'delete',
      path: `/me/favorites/${ID}`,
      accessToken: 'access-1',
      kind: 'user',
    });
  });

  it('never sends a bearer token on public or admin routes', async () => {
    const seen: ApiRequest[] = [];
    const store = createMemoryTokenStore();
    store.set(tokens(1));
    const client = createApiClient({
      transport: (req) => {
        seen.push(req);
        return Promise.resolve({ status: 200, body: { items: [] } });
      },
      tokens: store,
    });
    await client.call('listCategories');
    await client.call('adminListAdPlacements');
    expect(seen.map((r) => r.accessToken)).toEqual([null, null]);
    expect(seen[1]?.kind).toBe('admin');
  });

  it('validates request bodies and reports field issues without calling the network', async () => {
    const transport = vi.fn<Transport>();
    const client = createApiClient({ transport });
    const error = await client
      .call('login', { body: { email: 'not-an-email', password: '' } })
      .catch((e: unknown) => e);
    expect(isApiClientError(error)).toBe(true);
    if (isApiClientError(error)) {
      expect(error.code).toBe('validation_failed');
      expect(error.issueFor('email')).toBeTruthy();
      expect(error.messageKey).toBe('errors.validation_failed');
    }
    expect(transport).not.toHaveBeenCalled();
  });

  it('maps API errors to typed client errors', async () => {
    const client = createApiClient({
      transport: () => Promise.resolve({ status: 404, body: errorBody('not_found') }),
    });
    await expect(client.call('getPattern', { params: { id: ID } })).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
      requestId: 'req_1',
    });
  });

  it('maps a transport failure to a network error', async () => {
    const client = createApiClient({
      transport: () => Promise.reject(new TypeError('failed to fetch')),
    });
    await expect(client.call('listCategories')).rejects.toBeDefined();
  });

  it('stores tokens from login and clears them on logout', async () => {
    const store = createMemoryTokenStore();
    const client = createApiClient({
      tokens: store,
      transport: (req) =>
        Promise.resolve(
          req.operationId === 'login'
            ? { status: 200, body: { user, tokens: tokens(1) } }
            : { status: 200, body: { ok: true } },
        ),
    });
    await client.call('login', { body: { email: 'a@example.com', password: 'secret-password' } });
    expect(store.get()?.accessToken).toBe('access-1');
    await client.call('logout', { body: { refreshToken: tokens(1).refreshToken } });
    expect(store.get()).toBeNull();
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const store = createMemoryTokenStore();
    store.set(tokens(1));
    const calls: string[] = [];
    const client = createApiClient({
      tokens: store,
      transport: (req) => {
        calls.push(`${req.operationId}:${req.accessToken ?? '-'}`);
        if (req.operationId === 'refresh') return Promise.resolve({ status: 200, body: tokens(2) });
        return Promise.resolve(
          req.accessToken === 'access-2'
            ? { status: 200, body: user }
            : { status: 401, body: errorBody('unauthenticated') },
        );
      },
    });
    const me = await client.call('getMe');
    expect(me).toMatchObject({ id: ID });
    expect(calls).toEqual(['getMe:access-1', 'refresh:-', 'getMe:access-2']);
    expect(store.get()?.accessToken).toBe('access-2');
  });

  it('shares one refresh between parallel 401s', async () => {
    const store = createMemoryTokenStore();
    store.set(tokens(1));
    let refreshes = 0;
    const client = createApiClient({
      tokens: store,
      transport: (req) => {
        if (req.operationId === 'refresh') {
          refreshes += 1;
          return Promise.resolve({ status: 200, body: tokens(2) });
        }
        return Promise.resolve(
          req.accessToken === 'access-2'
            ? { status: 200, body: user }
            : { status: 401, body: errorBody('unauthenticated') },
        );
      },
    });
    await Promise.all([client.call('getMe'), client.call('getMe'), client.call('getMe')]);
    expect(refreshes).toBe(1);
  });

  it('signs out and notifies when the refresh fails', async () => {
    const store = createMemoryTokenStore();
    store.set(tokens(1));
    const onSessionLost = vi.fn();
    const client = createApiClient({
      tokens: store,
      onSessionLost,
      transport: () => Promise.resolve({ status: 401, body: errorBody('unauthenticated') }),
    });
    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(store.get()).toBeNull();
    expect(onSessionLost).toHaveBeenCalledOnce();
  });

  it('can reject responses that break the contract', async () => {
    const client = createApiClient({
      validateResponses: true,
      transport: () => Promise.resolve({ status: 200, body: { items: [{ nope: true }] } }),
    });
    await expect(client.call('listCategories')).rejects.toMatchObject({ code: 'internal_error' });
  });
});
