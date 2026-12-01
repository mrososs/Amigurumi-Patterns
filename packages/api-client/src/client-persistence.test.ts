import { describe, expect, it, vi } from 'vitest';
import type { AuthTokens } from '@amigurumi/contracts';
import {
  ApiClientError,
  createApiClient,
  createPersistentTokenStore,
  serializeSession,
  type ApiRequest,
  type ApiResponse,
  type SecretStorage,
  type Transport,
} from './index.ts';

const NOW = Date.parse('2026-12-01T10:00:00.000Z');
const USER = '0190a000-0000-7000-8000-000000000001';
const OTHER_USER = '0190a000-0000-7000-8000-000000000002';

const tokens = (n: number): AuthTokens => ({
  accessToken: `access-secret-${n}`,
  accessTokenExpiresAt: '2026-12-01T10:15:00.000Z',
  refreshToken: `refresh-secret-${n}-xxxxxxxxxxxxxxxx`,
  refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
});

const user = (id: string) => ({
  id,
  email: 'a@example.com',
  displayName: 'A',
  avatarMediaId: null,
  locale: 'ar',
  status: 'active',
  emailVerifiedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const unauth = { error: { code: 'unauthenticated', message: 'x', requestId: 'r' } };
const unavailable = { error: { code: 'unavailable', message: 'x', requestId: 'r' } };
const limited = { error: { code: 'rate_limited', message: 'x', requestId: 'r' } };

interface Fake extends SecretStorage {
  data: Map<string, string>;
  /** Milliseconds each write takes. */
  writeDelay: number;
}

function fakeStorage(initial?: Record<string, string>): Fake {
  const data = new Map(Object.entries(initial ?? {}));
  const fake: Fake = {
    data,
    writeDelay: 0,
    get: (key) => Promise.resolve(data.get(key) ?? null),
    async set(key, value) {
      await new Promise((resolve) => setTimeout(resolve, fake.writeDelay));
      data.set(key, value);
    },
    remove(key) {
      data.delete(key);
      return Promise.resolve();
    },
  };
  return fake;
}

const stored = (n: number, id = USER): string => serializeSession(tokens(n), id);
const storedRefresh = (fake: Fake): string | null => {
  const raw = fake.data.get('session');
  return raw ? (JSON.parse(raw) as { refreshToken: string }).refreshToken : null;
};
const ok = (body: unknown, status = 200): Promise<ApiResponse> => Promise.resolve({ status, body });

/** A server that rotates on every refresh: access-N / refresh-N, one step per call. */
function rotatingServer(start = 2) {
  let n = start - 1;
  const seen: ApiRequest[] = [];
  const refreshBodies: string[] = [];
  return {
    seen,
    refreshBodies,
    /** The only access token the server accepts (the newest it issued; `expire()` invalidates it). */
    latestAccess: tokens(start - 1).accessToken,
    get rotations() {
      return refreshBodies.length;
    },
    expire() {
      this.latestAccess = 'expired';
    },
    next(): AuthTokens {
      n += 1;
      this.latestAccess = tokens(n).accessToken;
      return tokens(n);
    },
    handler(
      req: ApiRequest,
      onApi: (req: ApiRequest) => Promise<ApiResponse>,
    ): Promise<ApiResponse> {
      seen.push(req);
      if (req.operationId === 'refresh') {
        refreshBodies.push((req.body as { refreshToken: string }).refreshToken);
        return ok(this.next());
      }
      return onApi(req);
    },
  };
}

async function restored(
  fake: Fake,
  transport: Transport,
  extra: { onSessionLost?: () => void } = {},
) {
  const store = createPersistentTokenStore(fake, { now: () => NOW });
  expect(await store.hydrate()).toBe('restored');
  const client = createApiClient({ tokens: store, transport, ...extra });
  return { store, client };
}

describe('restoring after a restart', () => {
  it('refreshes BEFORE the first request (no access token yet), then calls getMe with the new token', async () => {
    const fake = fakeStorage({ session: stored(1) });
    const server = rotatingServer(2);
    const { client } = await restored(fake, (req) => server.handler(req, () => ok(user(USER))));

    await expect(client.call('getMe')).resolves.toMatchObject({ id: USER });

    expect(server.seen.map((r) => r.operationId)).toEqual(['refresh', 'getMe']);
    expect(server.refreshBodies).toEqual([tokens(1).refreshToken]);
    expect(server.seen[1]?.accessToken).toBe(tokens(2).accessToken);
    expect(server.seen.every((r) => r.accessToken !== '')).toBe(true);
    expect(storedRefresh(fake)).toBe(tokens(2).refreshToken);
  });

  it('concurrent first requests share ONE refresh', async () => {
    const fake = fakeStorage({ session: stored(1) });
    const server = rotatingServer(2);
    const { client } = await restored(fake, (req) => server.handler(req, () => ok(user(USER))));
    await Promise.all([client.call('getMe'), client.call('getMe'), client.call('getMe')]);
    expect(server.rotations).toBe(1);
    expect(storedRefresh(fake)).toBe(tokens(2).refreshToken);
  });

  it('a rejected stored token (401) clears storage and reports the lost session exactly once', async () => {
    const fake = fakeStorage({ session: stored(1) });
    const lostWhenStorageWas: (string | null)[] = [];
    const onSessionLost = vi.fn(() => lostWhenStorageWas.push(fake.data.get('session') ?? null));
    const { client, store } = await restored(fake, () => ok(unauth, 401), { onSessionLost });

    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(client.call('getMe')).rejects.toBeInstanceOf(ApiClientError);

    expect(store.get()).toBeNull();
    expect(fake.data.has('session')).toBe(false);
    expect(onSessionLost).toHaveBeenCalledOnce();
    expect(lostWhenStorageWas).toEqual([null]);
  });

  it('a 403 on refresh is the same as a 401', async () => {
    const fake = fakeStorage({ session: stored(1) });
    const onSessionLost = vi.fn();
    const { client } = await restored(
      fake,
      () => ok({ error: { code: 'forbidden', message: 'x', requestId: 'r' } }, 403),
      { onSessionLost },
    );
    await expect(client.call('getMe')).rejects.toBeInstanceOf(ApiClientError);
    expect(fake.data.has('session')).toBe(false);
    expect(onSessionLost).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'the network is down',
      () => Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    ],
    ['the server is unavailable (503)', () => ok(unavailable, 503)],
    [
      'the server is overloaded (500)',
      () => ok({ error: { code: 'internal_error', message: 'x', requestId: 'r' } }, 500),
    ],
    ['the reader is rate limited (429)', () => ok(limited, 429)],
  ])('keeps the stored session when %s', async (_name, answer) => {
    const fake = fakeStorage({ session: stored(1) });
    const onSessionLost = vi.fn();
    const { client, store } = await restored(fake, answer, { onSessionLost });

    await expect(client.call('getMe')).rejects.toBeInstanceOf(ApiClientError);

    expect(onSessionLost).not.toHaveBeenCalled();
    expect(store.get()?.refreshToken).toBe(tokens(1).refreshToken);
    expect(storedRefresh(fake)).toBe(tokens(1).refreshToken);
  });

  it('keeps the stored session on 409 (another refresh won), and a later retry can still succeed', async () => {
    const fake = fakeStorage({ session: stored(1) });
    const onSessionLost = vi.fn();
    let conflict = true;
    const server = rotatingServer(2);
    const { client } = await restored(
      fake,
      (req) =>
        req.operationId === 'refresh' && conflict
          ? ok({ error: { code: 'conflict', message: 'x', requestId: 'r' } }, 409)
          : server.handler(req, (r) => (r.accessToken ? ok(user(USER)) : ok(unauth, 401))),
      { onSessionLost },
    );
    await expect(client.call('getMe')).rejects.toBeInstanceOf(ApiClientError);
    expect(onSessionLost).not.toHaveBeenCalled();
    expect(storedRefresh(fake)).toBe(tokens(1).refreshToken);

    conflict = false;
    await expect(client.call('getMe')).resolves.toMatchObject({ id: USER });
    expect(storedRefresh(fake)).toBe(tokens(2).refreshToken);
  });
});

describe('rotation', () => {
  it('the rotated refresh token is durable BEFORE the original request is retried', async () => {
    const fake = fakeStorage({ session: stored(1) });
    fake.writeDelay = 25;
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();

    const server = rotatingServer(2);
    const storedWhenSent: (string | null)[] = [];
    let first = true;
    const client = createApiClient({
      tokens: store,
      transport: (req) =>
        server.handler(req, () => {
          if (first) {
            first = false;
            return ok(unauth, 401);
          }
          storedWhenSent.push(storedRefresh(fake));
          return ok(user(USER));
        }),
    });

    await client.call('getMe');

    expect(storedWhenSent).toEqual([tokens(2).refreshToken]);
  });

  it('5 concurrent 401s cause exactly ONE refresh; every request is retried with the new token; the newest is stored', async () => {
    const fake = fakeStorage({ session: stored(1) });
    fake.writeDelay = 10;
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();

    const server = rotatingServer(2);
    const client = createApiClient({
      tokens: store,
      transport: (req) =>
        server.handler(req, (r) =>
          r.accessToken === tokens(1).accessToken ? ok(unauth, 401) : ok(user(USER)),
        ),
    });

    await Promise.all(Array.from({ length: 5 }, () => client.call('getMe')));

    expect(server.rotations).toBe(1);
    expect(server.refreshBodies).toEqual([tokens(1).refreshToken]);
    const retried = server.seen.filter(
      (r) => r.operationId === 'getMe' && r.accessToken === tokens(2).accessToken,
    );
    expect(retried).toHaveLength(5);
    expect(storedRefresh(fake)).toBe(tokens(2).refreshToken);
  });

  it('a 401 that arrives after another request already refreshed does not rotate again', async () => {
    const fake = fakeStorage();
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();

    const server = rotatingServer(2);
    let releaseSlow: (() => void) | undefined;
    const slow = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    let calls = 0;
    const client = createApiClient({
      tokens: store,
      transport: (req) =>
        server.handler(req, async (r) => {
          calls += 1;
          if (r.accessToken !== tokens(1).accessToken) return ok(user(USER));
          // the second request's 401 is held back until the first one has finished refreshing
          if (calls === 2) await slow;
          return ok(unauth, 401);
        }),
    });

    const quick = client.call('getMe');
    const late = client.call('getMe');
    await quick;
    releaseSlow?.();
    await late;

    expect(server.rotations).toBe(1);
    expect(storedRefresh(fake)).toBe(tokens(2).refreshToken);
  });

  it('survives a second rotation in a row: only the newest token is ever stored last', async () => {
    const fake = fakeStorage();
    fake.writeDelay = 5;
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();
    const server = rotatingServer(2);
    const client = createApiClient({
      tokens: store,
      transport: (req) =>
        server.handler(req, (r) =>
          r.accessToken === server.latestAccess ? ok(user(USER)) : ok(unauth, 401),
        ),
    });
    for (let round = 0; round < 3; round += 1) {
      server.expire();
      await client.call('getMe');
    }
    await store.flush();
    expect(server.rotations).toBe(3);
    expect(storedRefresh(fake)).toBe(tokens(4).refreshToken);
    expect(store.get()?.refreshToken).toBe(tokens(4).refreshToken);
  });
});

describe('sign-in, account switch, sign-out', () => {
  function loginTransport(id: string, n: number): Transport {
    return (req) =>
      req.operationId === 'login' ? ok({ user: user(id), tokens: tokens(n) }) : ok(unauth, 401);
  }
  const credentials = { body: { email: 'a@example.com', password: 'a-long-enough-password' } };

  it('stores the new pair with its owner before login resolves', async () => {
    const fake = fakeStorage();
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    const client = createApiClient({ tokens: store, transport: loginTransport(USER, 1) });
    await client.call('login', credentials);
    expect(fake.data.get('session')).toBe(stored(1));
  });

  it('tells the app about the previous account BEFORE the new tokens replace the stored ones', async () => {
    const fake = fakeStorage({ session: stored(1, USER) });
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    await store.hydrate();
    const events: { userId: string; previousUserId: string | null; storedUser: string | null }[] =
      [];
    const client = createApiClient({
      tokens: store,
      transport: loginTransport(OTHER_USER, 9),
      onSignIn: (event) =>
        events.push({
          ...event,
          storedUser:
            (JSON.parse(fake.data.get('session') ?? 'null') as { userId?: string } | null)
              ?.userId ?? null,
        }),
    });
    await client.call('login', credentials);
    expect(events).toEqual([{ userId: OTHER_USER, previousUserId: USER, storedUser: USER }]);
    expect(fake.data.get('session')).toBe(stored(9, OTHER_USER));
  });

  it('does not replay a request of the previous account under the new account', async () => {
    const fake = fakeStorage();
    const store = createPersistentTokenStore(fake, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const seen: ApiRequest[] = [];
    const client = createApiClient({
      tokens: store,
      transport: async (req) => {
        seen.push(req);
        if (req.operationId === 'login') return ok({ user: user(OTHER_USER), tokens: tokens(9) });
        if (req.operationId === 'refresh') return ok(tokens(10));
        await gate;
        return ok(unauth, 401);
      },
    });
    const old = client.call('getMe').catch((e: unknown) => e);
    await client.call('login', credentials);
    release?.();
    const result = await old;
    expect(result).toBeInstanceOf(ApiClientError);
    // exactly one getMe was sent: with account A's token, never repeated for B
    expect(seen.filter((r) => r.operationId === 'getMe')).toHaveLength(1);
  });

  it('logout and deleteMe clear storage', async () => {
    for (const operation of ['logout', 'deleteMe'] as const) {
      const fake = fakeStorage();
      const store = createPersistentTokenStore(fake, { now: () => NOW });
      store.set(tokens(1), USER);
      await store.flush();
      const client = createApiClient({ tokens: store, transport: () => ok({ ok: true }) });
      await client.call(
        operation,
        operation === 'logout' ? { body: { refreshToken: tokens(1).refreshToken } } : {},
      );
      expect(fake.data.has('session')).toBe(false);
      expect(store.get()).toBeNull();
    }
  });
});
