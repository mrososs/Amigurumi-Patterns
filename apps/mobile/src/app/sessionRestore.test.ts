import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  ApiClientError,
  createApiClient,
  createPersistentTokenStore,
  serializeSession,
  type ApiRequest,
  type ApiResponse,
  type PersistentTokenStore,
  type Transport,
} from '@amigurumi/api-client';
import type { AuthTokens } from '@amigurumi/contracts';
import { createFakeSecureSession, type FakeSecureSession } from '../native/secureSessionFakes.ts';
import { errorBody, fakeUser } from '../shared/components/testing.ts';
import { useRestoreStore } from '../stores/sessionRestore.ts';
import { useSessionStore } from '../stores/session.ts';
import { createSessionRestore } from './sessionRestore.ts';

const USER = fakeUser.id;
const tokens = (n: number): AuthTokens => ({
  accessToken: `access-secret-${n}`,
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshToken: `refresh-secret-${n}-xxxxxxxxxxxxxxxx`,
  refreshTokenExpiresAt: '2031-01-01T00:00:00.000Z',
});
const stored = (n: number): string => serializeSession(tokens(n), USER);
const reply = (status: number, body: unknown): Promise<ApiResponse> =>
  Promise.resolve({ status, body });

interface Run {
  secure: FakeSecureSession;
  store: PersistentTokenStore;
  restore: ReturnType<typeof createSessionRestore>;
  seen: ApiRequest[];
  lost: ReturnType<typeof vi.fn>;
  phase(): string;
  signedIn(): boolean;
  storedRefresh(): string | null;
}

function setup(initial: Record<string, string>, transport: Transport): Run {
  setActivePinia(createPinia());
  const secure = createFakeSecureSession(initial);
  const store = createPersistentTokenStore(secure);
  const seen: ApiRequest[] = [];
  const lost = vi.fn();
  const client = createApiClient({
    tokens: store,
    onSessionLost: lost,
    transport: (request) => {
      seen.push(request);
      return transport(request);
    },
  });
  const session = useSessionStore();
  const state = useRestoreStore();
  const restore = createSessionRestore({
    tokens: store,
    client,
    session,
    onboarding: { markOnboardingSeen: vi.fn() },
    progress: state,
  });
  return {
    secure,
    store,
    restore,
    seen,
    lost,
    phase: () => state.phase,
    signedIn: () => session.isSignedIn,
    storedRefresh: () => {
      const raw = secure.data.get('session');
      return raw ? (JSON.parse(raw) as { refreshToken: string }).refreshToken : null;
    },
  };
}

/** A server that rotates on refresh and answers getMe for the access token it issued. */
function server(): Transport {
  let n = 1;
  return (request) => {
    if (request.operationId === 'refresh') {
      n += 1;
      return reply(200, tokens(n));
    }
    return request.accessToken === tokens(n).accessToken
      ? reply(200, fakeUser)
      : reply(401, errorBody('unauthenticated'));
  };
}

const logged: string[] = [];
beforeEach(() => {
  logged.length = 0;
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

function expectNoSecretAnywhere(run: Run) {
  expect(logged.join('\n')).not.toMatch(/secret|refresh-secret|access-secret/);
  expect(JSON.stringify(useSessionStore().$state)).not.toMatch(/secret/);
  expect(JSON.stringify(useRestoreStore().$state)).not.toMatch(/secret/);
  expect(JSON.stringify(run.store.get()?.refreshToken)).toBeDefined();
}

describe('start-up restore', () => {
  it('nothing stored: signed out at once, nothing asked of the server', async () => {
    const run = setup({}, () => reply(500, errorBody('internal_error')));
    await run.restore.start();
    await run.restore.settled;
    expect(run.signedIn()).toBe(false);
    expect(run.phase()).toBe('ready');
    expect(run.seen).toEqual([]);
  });

  it('a stored refresh token signs the reader back in: refresh first, then the profile; the rotated token is stored', async () => {
    const run = setup({ session: stored(1) }, server());
    await run.restore.start();
    expect(run.phase()).toBe('restoring'); // the splash, never the sign-in screen
    expect(run.signedIn()).toBe(false);
    await run.restore.settled;

    expect(run.phase()).toBe('ready');
    expect(run.signedIn()).toBe(true);
    expect(useSessionStore().user?.id).toBe(USER);
    expect(run.seen.map((r) => r.operationId)).toEqual(['refresh', 'getMe']);
    expect(run.storedRefresh()).toBe(tokens(2).refreshToken);
    expectNoSecretAnywhere(run);
  });

  it('starts from empty caches: only the profile is filled in, nothing else exists yet', async () => {
    const run = setup({ session: stored(1) }, server());
    await run.restore.start();
    await run.restore.settled;
    expect(Object.keys(useSessionStore().$state)).toEqual(['user']);
  });

  it('a rejected stored token (401): storage cleared, signed out, session loss reported once, no error state', async () => {
    const run = setup({ session: stored(1) }, () => reply(401, errorBody('unauthenticated')));
    await run.restore.start();
    await run.restore.settled;

    expect(run.signedIn()).toBe(false);
    expect(run.phase()).toBe('ready');
    expect(run.secure.data.has('session')).toBe(false);
    expect(run.lost).toHaveBeenCalledOnce();
    expect(run.seen.filter((r) => r.operationId === 'refresh')).toHaveLength(1); // no loop
  });

  it.each([
    [
      'the network is down',
      () => Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    ],
    ['the server fails (503)', () => reply(503, errorBody('unavailable'))],
    ['the reader is rate limited (429)', () => reply(429, errorBody('rate_limited'))],
  ])(
    '%s: the session is kept, the error state offers Retry, nobody is signed out',
    async (_name, answer) => {
      const run = setup({ session: stored(1) }, answer);
      await run.restore.start();
      await run.restore.whenIdle();

      expect(run.phase()).toBe('failed');
      expect(useRestoreStore().error).toBeInstanceOf(ApiClientError);
      expect(run.signedIn()).toBe(false);
      expect(run.storedRefresh()).toBe(tokens(1).refreshToken);
      expect(run.store.get()).not.toBeNull();
      expect(run.lost).not.toHaveBeenCalled();
      expectNoSecretAnywhere(run);
    },
  );

  it('Retry after a failure signs in when the server is back', async () => {
    let down = true;
    const ok = server();
    const run = setup({ session: stored(1) }, (request) =>
      down ? reply(503, errorBody('unavailable')) : ok(request),
    );
    await run.restore.start();
    await run.restore.whenIdle();
    expect(run.phase()).toBe('failed');

    down = false;
    const retrying = run.restore.retry();
    expect(run.phase()).toBe('restoring');
    await retrying;
    expect(run.phase()).toBe('ready');
    expect(run.signedIn()).toBe(true);
    expect(run.storedRefresh()).toBe(tokens(2).refreshToken);
  });

  it('a double tap on Retry starts one attempt', async () => {
    let down = true;
    const ok = server();
    const run = setup({ session: stored(1) }, (request) =>
      down ? reply(503, errorBody('unavailable')) : ok(request),
    );
    await run.restore.start();
    await run.restore.whenIdle();
    down = false;
    run.seen.length = 0;
    await Promise.all([run.restore.retry(), run.restore.retry()]);
    expect(run.seen.filter((r) => r.operationId === 'refresh')).toHaveLength(1);
  });

  it('the first navigation waits for the restore (settled stays pending while it fails)', async () => {
    const run = setup({ session: stored(1) }, () => reply(503, errorBody('unavailable')));
    let settled = false;
    void run.restore.settled.then(() => {
      settled = true;
    });
    await run.restore.start();
    await run.restore.whenIdle();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(settled).toBe(false);
  });

  it.each([
    ['corrupt text', 'definitely not json'],
    ['another version', JSON.stringify({ ...JSON.parse(stored(1)), v: 2 })],
    [
      'an expired token',
      JSON.stringify({
        ...JSON.parse(stored(1)),
        refreshTokenExpiresAt: '2020-01-01T00:00:00.000Z',
      }),
    ],
    ['an extra access token', JSON.stringify({ ...JSON.parse(stored(1)), accessToken: 'x' })],
  ])('%s in storage: ignored and cleared, signed out, no request, no error', async (_name, raw) => {
    const run = setup({ session: raw }, () => reply(500, errorBody('internal_error')));
    await run.restore.start();
    await run.restore.settled;
    expect(run.signedIn()).toBe(false);
    expect(run.phase()).toBe('ready');
    expect(run.secure.data.has('session')).toBe(false);
    expect(run.seen).toEqual([]);
  });

  it('an unreadable storage means signed out for this run and nothing is deleted', async () => {
    setActivePinia(createPinia());
    const secure = createFakeSecureSession({ session: stored(1) });
    secure.failNext = 1;
    const store = createPersistentTokenStore(secure);
    const restore = createSessionRestore({
      tokens: store,
      client: createApiClient({ tokens: store, transport: () => reply(500, {}) }),
      session: useSessionStore(),
      progress: useRestoreStore(),
    });
    await restore.start();
    await restore.settled;
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(secure.data.has('session')).toBe(true);
  });
});
