import { describe, expect, it } from 'vitest';
import { MOCK_CREDENTIALS } from './fixtures/readers.ts';
import { expireAccessTokens } from './handlers/tokens.ts';
import { MOCK_IDS, uuid } from './ids.ts';
import {
  createKit,
  expectApiError,
  raw,
  errorCode,
  registerReader,
  signInAdmin,
  signInDemo,
} from './testkit.ts';

describe('reader authentication', () => {
  it('logs the demo reader in and rejects a wrong password with 401', async () => {
    const kit = createKit();
    await signInDemo(kit);
    expect((await kit.client.call('getMe')).id).toBe(MOCK_IDS.demoUser);
    await expectApiError(
      createKit().client.call('login', {
        body: { email: MOCK_CREDENTIALS.reader.email, password: 'wrong-password-1' },
      }),
      'unauthenticated',
      401,
    );
  });

  it('issues fake tokens shaped mock.<userId>.<n>', async () => {
    const kit = createKit();
    await signInDemo(kit);
    expect(kit.client.tokens.get()?.accessToken).toMatch(
      new RegExp(`^mock\\.${MOCK_IDS.demoUser}\\.\\d+$`),
    );
  });

  it('answers 401 on reader routes without or with a bad token', async () => {
    const kit = createKit();
    expect((await raw(kit, 'getMe')).status).toBe(401);
    expect((await raw(kit, 'getMe', { accessToken: 'mock.nonsense.1' })).status).toBe(401);
  });

  it('rotates the refresh token: the old one stops working and reuse kills the family', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const first = kit.client.tokens.get();
    expect(first).not.toBeNull();
    const renewed = await kit.client.call('refresh', {
      body: { refreshToken: first?.refreshToken ?? '' },
    });
    expect(renewed.refreshToken).not.toBe(first?.refreshToken);
    expect(renewed.accessToken).not.toBe(first?.accessToken);

    const replay = await raw(kit, 'refresh', { body: { refreshToken: first?.refreshToken } });
    expect(replay.status).toBe(401);
    // Reuse detection revoked the family, so even the fresh token is dead now.
    const fresh = await raw(kit, 'refresh', { body: { refreshToken: renewed.refreshToken } });
    expect(fresh.status).toBe(401);
    expect((await raw(kit, 'getMe', { accessToken: renewed.accessToken })).status).toBe(401);
  });

  it('refreshes transparently when the access token expired', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const before = kit.client.tokens.get()?.accessToken;
    expireAccessTokens(kit.db);
    expect((await kit.client.call('getMe')).id).toBe(MOCK_IDS.demoUser);
    expect(kit.client.tokens.get()?.accessToken).not.toBe(before);
  });

  it('logout revokes the session', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const tokens = kit.client.tokens.get();
    await kit.client.call('logout', { body: { refreshToken: tokens?.refreshToken ?? '' } });
    expect(kit.client.tokens.get()).toBeNull();
    expect((await raw(kit, 'getMe', { accessToken: tokens?.accessToken })).status).toBe(401);
    expect(
      (await raw(kit, 'refresh', { body: { refreshToken: tokens?.refreshToken } })).status,
    ).toBe(401);
  });

  it('register creates a reader, refuses duplicates with 409 and keeps data separate', async () => {
    const kit = createKit();
    await registerReader(kit, 'Fresh.Reader@Example.test');
    const me = await kit.client.call('getMe');
    expect(me.email).toBe('fresh.reader@example.test');
    expect((await kit.client.call('listFavorites')).items).toHaveLength(0);
    await expectApiError(registerReader(kit, 'demo@amigurumi.test'), 'conflict', 409);
  });

  it('a suspended reader gets 403 on login, on /me routes and on refresh', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const tokens = kit.client.tokens.get();
    await signInAdmin(kit);
    await kit.client.call('adminUpdateUserStatus', {
      params: { id: MOCK_IDS.demoUser },
      body: { status: 'suspended' },
    });
    expect((await raw(kit, 'getMe', { accessToken: tokens?.accessToken })).status).toBe(403);
    expect(
      (await raw(kit, 'refresh', { body: { refreshToken: tokens?.refreshToken } })).status,
    ).toBe(403);
    await expectApiError(
      createKit().client.call('login', {
        body: { email: 'reem.harbi@example.test', password: 'reader-password-1' },
      }),
      'forbidden',
      403,
    );
  });

  it('forgotPassword always answers ok; resetPassword with the demo token changes the password', async () => {
    const kit = createKit();
    await kit.client.call('forgotPassword', { body: { email: 'ghost@example.test' } });
    await kit.client.call('resetPassword', {
      body: { token: MOCK_CREDENTIALS.resetToken, password: 'brand-new-password-1' },
    });
    await expectApiError(
      kit.client.call('login', { body: { ...MOCK_CREDENTIALS.reader } }),
      'unauthenticated',
    );
    await kit.client.call('login', {
      body: { email: MOCK_CREDENTIALS.reader.email, password: 'brand-new-password-1' },
    });
    await expectApiError(
      kit.client.call('resetPassword', {
        body: { token: 'x'.repeat(30), password: 'whatever-password-1' },
      }),
      'validation_failed',
      400,
    );
  });

  it('deleteMe removes the account and every private record', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.call('deleteMe');
    expect(kit.db.favorites.some((f) => f.userId === MOCK_IDS.demoUser)).toBe(false);
    expect(kit.db.notes.some((n) => n.userId === MOCK_IDS.demoUser)).toBe(false);
    await expectApiError(
      kit.client.call('login', { body: { ...MOCK_CREDENTIALS.reader } }),
      'unauthenticated',
    );
  });

  it("lists signed-in devices and revokes only the reader's own", async () => {
    const kit = createKit();
    await signInDemo(kit);
    await signInDemo(kit);
    const sessions = await kit.client.call('listMySessions');
    expect(sessions.items).toHaveLength(2);
    const other = createKit();
    await registerReader(other);
    await expectApiError(
      other.client.call('revokeMySession', { params: { id: uuid(1) } }),
      'not_found',
      404,
    );
  });
});

describe('request validation', () => {
  it('rejects invalid query, unknown parameters and malformed ids with 400 and details', async () => {
    const kit = createKit();
    const tooBig = await raw(kit, 'listPatterns', { query: { pageSize: 500 } });
    expect(tooBig.status).toBe(400);
    expect(errorCode(tooBig)).toBe('validation_failed');
    expect(JSON.stringify(tooBig.body)).toContain('pageSize');

    expect((await raw(kit, 'listPatterns', { query: { colour: 'red' } })).status).toBe(400);
    expect((await raw(kit, 'listCategories', { query: { page: 1 } })).status).toBe(400);

    const badId = await raw(kit, 'getPattern', { params: { id: 'not-a-uuid' } });
    expect(badId.status).toBe(400);
    expect(JSON.stringify(badId.body)).toContain('"path":"id"');

    const badBody = await raw(kit, 'login', { body: { email: 'nope' } });
    expect(badBody.status).toBe(400);
    expect(errorCode(badBody)).toBe('validation_failed');
  });

  it('every error carries a requestId', async () => {
    const kit = createKit();
    const res = await raw(kit, 'getMe');
    expect((res.body as { error: { requestId: string } }).error.requestId).toMatch(/^mock_/);
  });
});
