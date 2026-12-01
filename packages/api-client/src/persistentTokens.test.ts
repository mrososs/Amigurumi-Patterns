import { describe, expect, it, vi } from 'vitest';
import type { AuthTokens } from '@amigurumi/contracts';
import {
  createPersistentTokenStore,
  hasAccessToken,
  parseStoredSession,
  serializeSession,
  type SecretStorage,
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

interface FakeStorage extends SecretStorage {
  data: Map<string, string>;
  /** Every write and removal in the order it FINISHED. */
  log: string[];
  failNext: number;
  delays: number[];
}

function fakeStorage(initial?: Record<string, string>): FakeStorage {
  const data = new Map(Object.entries(initial ?? {}));
  const fake: FakeStorage = {
    data,
    log: [],
    failNext: 0,
    delays: [],
    async get(key) {
      return Promise.resolve(data.get(key) ?? null);
    },
    async set(key, value) {
      if (fake.failNext > 0) {
        fake.failNext -= 1;
        throw new Error('storage failed');
      }
      const delay = fake.delays.shift() ?? 0;
      await new Promise((resolve) => setTimeout(resolve, delay));
      data.set(key, value);
      fake.log.push(`set:${value}`);
    },
    async remove(key) {
      if (fake.failNext > 0) {
        fake.failNext -= 1;
        throw new Error('storage failed');
      }
      data.delete(key);
      fake.log.push('remove');
      return Promise.resolve();
    },
  };
  return fake;
}

const stored = (n: number, user = USER): string => serializeSession(tokens(n), user);

describe('stored payload', () => {
  it('is small versioned JSON with the refresh token, its expiry and the owner, and never the access token', () => {
    const text = stored(1);
    expect(JSON.parse(text)).toEqual({
      v: 1,
      refreshToken: tokens(1).refreshToken,
      refreshTokenExpiresAt: tokens(1).refreshTokenExpiresAt,
      userId: USER,
    });
    expect(text).not.toContain('access-secret');
  });

  it.each([
    ['not JSON', '{nope'],
    ['an array', '[]'],
    ['another version', JSON.stringify({ ...JSON.parse(stored(1)), v: 2 })],
    ['a missing field', JSON.stringify({ v: 1, refreshToken: 'x' })],
    ['an empty token', JSON.stringify({ ...JSON.parse(stored(1)), refreshToken: '' })],
    ['an extra field', JSON.stringify({ ...JSON.parse(stored(1)), accessToken: 'leak' })],
    ['a bad date', JSON.stringify({ ...JSON.parse(stored(1)), refreshTokenExpiresAt: 'soon' })],
    [
      'an expired token',
      JSON.stringify({
        ...JSON.parse(stored(1)),
        refreshTokenExpiresAt: '2026-11-01T00:00:00.000Z',
      }),
    ],
  ])('rejects %s', (_name, raw) => {
    expect(parseStoredSession(raw, NOW)).toBeNull();
  });

  it('accepts what it wrote', () => {
    expect(parseStoredSession(stored(1), NOW)).toMatchObject({ userId: USER });
  });
});

describe('hydrate', () => {
  it('starts empty when nothing is stored', async () => {
    const store = createPersistentTokenStore(fakeStorage(), { now: () => NOW });
    expect(await store.hydrate()).toBe('empty');
    expect(store.get()).toBeNull();
    expect(store.userId()).toBeNull();
  });

  it('restores a valid refresh token without an access token, and writes nothing back', async () => {
    const storage = fakeStorage({ session: stored(3) });
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    const seen = vi.fn();
    store.subscribe(seen);
    expect(await store.hydrate()).toBe('restored');
    const held = store.get();
    expect(held?.refreshToken).toBe(tokens(3).refreshToken);
    expect(held?.refreshTokenExpiresAt).toBe(tokens(3).refreshTokenExpiresAt);
    expect(hasAccessToken(held)).toBe(false);
    expect(store.userId()).toBe(USER);
    expect(seen).toHaveBeenCalledOnce();
    await store.flush();
    expect(storage.log).toEqual([]);
  });

  it('is idempotent', async () => {
    const storage = fakeStorage({ session: stored(1) });
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    const first = store.hydrate();
    expect(store.hydrate()).toBe(first);
    expect(await first).toBe('restored');
  });

  it.each([
    ['corrupt text', 'not json at all'],
    ['another version', JSON.stringify({ ...JSON.parse(stored(1)), v: 7 })],
    [
      'an expired token',
      JSON.stringify({
        ...JSON.parse(stored(1)),
        refreshTokenExpiresAt: '2026-01-01T00:00:00.000Z',
      }),
    ],
  ])('discards and removes %s', async (_name, raw) => {
    const storage = fakeStorage({ session: raw });
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    expect(await store.hydrate()).toBe('discarded');
    expect(store.get()).toBeNull();
    expect(storage.data.has('session')).toBe(false);
  });

  it('survives an unreadable store: signed out for this run, nothing deleted, observer told', async () => {
    const storage = fakeStorage({ session: stored(1) });
    storage.get = () => Promise.reject(new Error('keystore busy'));
    const onPersistError = vi.fn();
    const store = createPersistentTokenStore(storage, { now: () => NOW, onPersistError });
    expect(await store.hydrate()).toBe('empty');
    expect(store.get()).toBeNull();
    expect(storage.data.has('session')).toBe(true);
    expect(onPersistError).toHaveBeenCalledWith('read');
  });

  it('never overwrites a sign-in that happened while it was reading', async () => {
    const storage = fakeStorage({ session: stored(1, OTHER_USER) });
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    const hydrating = store.hydrate();
    store.set(tokens(2), USER);
    expect(await hydrating).toBe('empty');
    await store.flush();
    expect(store.get()?.accessToken).toBe(tokens(2).accessToken);
    expect(store.userId()).toBe(USER);
    expect(storage.data.get('session')).toBe(stored(2));
  });
});

describe('write-through', () => {
  it('stores the refresh token with its owner, never the access token', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(1));
    expect([...storage.data.values()].join()).not.toContain('access-secret');
  });

  it('memory changes at once; the stored copy follows', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    expect(store.get()?.accessToken).toBe(tokens(1).accessToken);
    expect(storage.data.size).toBe(0);
    await store.flush();
    expect(storage.data.size).toBe(1);
  });

  it('writes in the order issued even when earlier writes are slower; the last set wins', async () => {
    const storage = fakeStorage();
    storage.delays = [30, 15, 0, 5, 0];
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    for (let n = 1; n <= 5; n += 1) store.set(tokens(n), USER);
    await store.flush();
    expect(storage.log).toEqual([1, 2, 3, 4, 5].map((n) => `set:${stored(n)}`));
    expect(storage.data.get('session')).toBe(stored(5));
  });

  it('flush covers writes issued before it, not after', async () => {
    const storage = fakeStorage();
    storage.delays = [20];
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    const flushed = store.flush();
    expect(storage.data.size).toBe(0);
    await flushed;
    expect(storage.data.get('session')).toBe(stored(1));
    await expect(store.flush()).resolves.toBeUndefined();
  });

  it('does not write again when only the access token changed (a refresh always changes the refresh token)', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    store.set({ ...tokens(1), accessToken: 'another-access-token' });
    await store.flush();
    expect(storage.log).toHaveLength(1);
  });

  it('keeps the owner across refreshes and drops it on sign-out', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    store.set(tokens(2));
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(2));
    expect(store.userId()).toBe(USER);
    store.set(null);
    await store.flush();
    expect(storage.data.has('session')).toBe(false);
    expect(store.userId()).toBeNull();
  });

  it('keeps a pair nobody owns in memory only', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1));
    await store.flush();
    expect(storage.log).toEqual([]);
    expect(store.get()).not.toBeNull();
  });

  it('retries a failed write once, and never throws when storage stays broken', async () => {
    const storage = fakeStorage();
    const onPersistError = vi.fn();
    const store = createPersistentTokenStore(storage, { now: () => NOW, onPersistError });
    storage.failNext = 1;
    store.set(tokens(1), USER);
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(1));
    expect(onPersistError).not.toHaveBeenCalled();

    storage.failNext = 2;
    store.set(tokens(2), USER);
    await expect(store.flush()).resolves.toBeUndefined();
    expect(onPersistError).toHaveBeenCalledWith('write');
    expect(store.get()?.accessToken).toBe(tokens(2).accessToken);
    // The same value is attempted again later, not assumed stored.
    store.set(tokens(2), USER);
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(2));
  });

  it('reports only the operation, never token content', async () => {
    const storage = fakeStorage();
    storage.failNext = 2;
    const reports: unknown[][] = [];
    const store = createPersistentTokenStore(storage, {
      now: () => NOW,
      onPersistError: (...args) => reports.push(args),
    });
    store.set(tokens(1), USER);
    await store.flush();
    expect(JSON.stringify(reports)).toBe('[["write"]]');
  });
});

describe('forget', () => {
  it('removes the stored copy now, keeps memory, and stays off until the next sign-in', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.flush();

    await store.forget();
    expect(storage.data.has('session')).toBe(false);
    expect(store.get()).not.toBeNull();

    // A rotation during the last request (logout) must not bring the token back.
    store.set(tokens(2));
    await store.flush();
    expect(storage.data.has('session')).toBe(false);

    // Signing in again persists again.
    store.set(tokens(3), OTHER_USER);
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(3, OTHER_USER));
  });

  it('can be undone by re-setting the pair with its owner (a failed account deletion)', async () => {
    const storage = fakeStorage();
    const store = createPersistentTokenStore(storage, { now: () => NOW });
    store.set(tokens(1), USER);
    await store.forget();
    const held = store.get();
    store.set(held, store.userId() ?? undefined);
    await store.flush();
    expect(storage.data.get('session')).toBe(stored(1));
  });
});
