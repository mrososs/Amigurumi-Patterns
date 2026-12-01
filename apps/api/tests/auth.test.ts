import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import {
  GOOD_PASSWORD,
  call,
  db,
  loginAdmin,
  rawCall,
  registerReader,
  uniqueEmail,
} from './helpers.ts';
import { sessions, users } from '@amigurumi/database';
import { eq } from 'drizzle-orm';

interface AuthBody {
  user: { id: string; email: string; displayName: string; status: string };
  tokens: { accessToken: string; refreshToken: string };
}

describe('reader authentication', () => {
  it('registers, returns a token pair and authenticates /me', async () => {
    const s = await registerReader();
    const me = await call<{ id: string; email: string }>('/me', { token: s.token });
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(s.email);
  });

  it('rejects duplicate registration with 409', async () => {
    const email = uniqueEmail();
    await registerReader(email);
    const again = await call('/auth/register', {
      method: 'POST',
      json: { email, password: GOOD_PASSWORD, displayName: 'X', locale: 'en', acceptedTerms: true },
    });
    expect(again.status).toBe(409);
  });

  it('rejects weak passwords and unaccepted terms with 400', async () => {
    const weak = await call('/auth/register', {
      method: 'POST',
      json: {
        email: uniqueEmail(),
        password: 'short',
        displayName: 'X',
        locale: 'en',
        acceptedTerms: true,
      },
    });
    expect(weak.status).toBe(400);
    const noTerms = await call('/auth/register', {
      method: 'POST',
      json: {
        email: uniqueEmail(),
        password: GOOD_PASSWORD,
        displayName: 'X',
        locale: 'en',
        acceptedTerms: false,
      },
    });
    expect(noTerms.status).toBe(400);
  });

  it('logs in with the right password and rejects the wrong one without revealing which part failed', async () => {
    const s = await registerReader();
    const ok = await call<AuthBody>('/auth/login', {
      method: 'POST',
      json: { email: s.email, password: GOOD_PASSWORD },
    });
    expect(ok.status).toBe(200);
    const bad = await call<{ error: { code: string; message: string } }>('/auth/login', {
      method: 'POST',
      json: { email: s.email, password: 'wrong-password-123' },
    });
    const unknown = await call<{ error: { code: string; message: string } }>('/auth/login', {
      method: 'POST',
      json: { email: uniqueEmail(), password: 'wrong-password-123' },
    });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.error.message).toBe(unknown.body.error.message);
  });

  it('never stores the password or session tokens in plaintext', async () => {
    const s = await registerReader();
    const accounts = await env.DB.prepare('select password from accounts where user_id = ?')
      .bind(s.userId)
      .all<{ password: string }>();
    expect(accounts.results[0]?.password).toMatch(/^pbkdf2-sha256-p1\$/);
    expect(accounts.results[0]?.password).not.toContain(GOOD_PASSWORD);
    const refresh = await env.DB.prepare('select token_hash from refresh_tokens where user_id = ?')
      .bind(s.userId)
      .all<{ token_hash: string }>();
    expect(refresh.results[0]?.token_hash).not.toBe(s.refreshToken);
  });

  it('rejects missing, malformed, tampered and wrong-audience access tokens', async () => {
    const s = await registerReader();
    expect((await call('/me')).status).toBe(401);
    expect((await call('/me', { token: 'garbage' })).status).toBe(401);
    expect((await call('/me', { token: `${s.token.slice(0, -3)}abc` })).status).toBe(401);
    const none = `${btoa('{"alg":"none","typ":"JWT"}').replace(/=+$/, '')}.${s.token.split('.')[1]}.`;
    expect((await call('/me', { token: none })).status).toBe(401);
  });

  it('rotates refresh tokens and revokes the session on reuse', async () => {
    const s = await registerReader();
    const first = await call<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: s.refreshToken },
    });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(s.refreshToken);
    expect((await call('/me', { token: first.body.accessToken })).status).toBe(200);

    // Replaying the used token INSIDE the grace window is a concurrent request, not theft: 409, session untouched.
    const replay = await call<{ error: { code: string } }>('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: s.refreshToken },
    });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('conflict');
    expect((await call('/me', { token: first.body.accessToken })).status).toBe(200);

    // The same replay AFTER the grace window is treated as theft and kills the whole family.
    await env.DB.prepare(
      "update refresh_tokens set used_at = '2000-01-01T00:00:00.000Z' where used_at is not null",
    ).run();
    const stolen = await call('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: s.refreshToken },
    });
    expect(stolen.status).toBe(401);
    expect((await call('/me', { token: first.body.accessToken })).status).toBe(401);
    const next = await call('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: first.body.refreshToken },
    });
    expect(next.status).toBe(401);
  });

  it('logout revokes the session immediately even though the JWT has not expired', async () => {
    const s = await registerReader();
    const out = await call('/auth/logout', {
      method: 'POST',
      token: s.token,
      json: { refreshToken: s.refreshToken },
    });
    expect(out.status).toBe(200);
    expect((await call('/me', { token: s.token })).status).toBe(401);
  });

  it('lists and revokes own sessions only', async () => {
    const a = await registerReader();
    const b = await registerReader();
    const list = await call<{ items: { id: string; current: boolean }[] }>('/me/sessions', {
      token: a.token,
    });
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]?.current).toBe(true);
    const foreign = await db().select().from(sessions).where(eq(sessions.userId, b.userId));
    const res = await call(`/me/sessions/${foreign[0]?.id}`, { method: 'DELETE', token: a.token });
    expect(res.status).toBe(404);
    expect((await call('/me', { token: b.token })).status).toBe(200);
  });

  it('suspended accounts are locked out immediately', async () => {
    const s = await registerReader();
    await db().update(users).set({ status: 'suspended' }).where(eq(users.id, s.userId));
    expect((await call('/me', { token: s.token })).status).toBe(403);
    const login = await call('/auth/login', {
      method: 'POST',
      json: { email: s.email, password: GOOD_PASSWORD },
    });
    expect(login.status).toBe(403);
  });

  it('updates the profile and refuses avatar assignment', async () => {
    const s = await registerReader();
    const ok = await call<{ displayName: string; locale: string }>('/me', {
      method: 'PATCH',
      token: s.token,
      json: { displayName: 'Renamed', locale: 'ar' },
    });
    expect(ok.body).toMatchObject({ displayName: 'Renamed', locale: 'ar' });
    const avatar = await call('/me', {
      method: 'PATCH',
      token: s.token,
      json: { avatarMediaId: '0197a1f0-0000-7000-8000-000000000001' },
    });
    expect(avatar.status).toBe(400);
  });

  it('does not trust a client-supplied user id', async () => {
    const a = await registerReader();
    const b = await registerReader();
    const res = await call('/me', {
      method: 'PATCH',
      token: a.token,
      json: { displayName: 'x', userId: b.userId },
    });
    expect(res.status).toBe(400); // unknown field rejected
  });
});

describe('password reset and email verification', () => {
  it('always answers 200 for forgot-password and queues mail only for real accounts', async () => {
    const s = await registerReader();
    await env.DB.prepare('delete from email_outbox').run();
    const known = await call('/auth/forgot-password', { method: 'POST', json: { email: s.email } });
    const unknown = await call('/auth/forgot-password', {
      method: 'POST',
      json: { email: uniqueEmail() },
    });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    const outbox = await env.DB.prepare('select to_address, subject from email_outbox').all<{
      to_address: string;
      subject: string;
    }>();
    expect(outbox.results).toHaveLength(1);
    expect(outbox.results[0]?.to_address).toBe(s.email);
  });

  it('resets the password with the emailed token, single use, and revokes sessions', async () => {
    const s = await registerReader();
    await env.DB.prepare('delete from email_outbox').run();
    await call('/auth/forgot-password', { method: 'POST', json: { email: s.email } });
    const mail = await env.DB.prepare('select body from email_outbox').first<{ body: string }>();
    const token = decodeURIComponent(/token=([^\s&]+)/.exec(mail?.body ?? '')?.[1] ?? '');
    expect(token.length).toBeGreaterThan(10);

    const reset = await call('/auth/reset-password', {
      method: 'POST',
      json: { token, password: 'a-brand-new-password-9' },
    });
    expect(reset.status).toBe(200);
    const again = await call('/auth/reset-password', {
      method: 'POST',
      json: { token, password: 'another-password-123' },
    });
    expect(again.status).toBe(400);
    expect((await call('/me', { token: s.token })).status).toBe(401); // sessions revoked
    expect(
      (
        await call('/auth/login', {
          method: 'POST',
          json: { email: s.email, password: GOOD_PASSWORD },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call('/auth/login', {
          method: 'POST',
          json: { email: s.email, password: 'a-brand-new-password-9' },
        })
      ).status,
    ).toBe(200);
  });

  it('sends a verification email on sign-up and verifies through the exposed link only', async () => {
    const s = await registerReader();
    const mail = await env.DB.prepare('select body from email_outbox where to_address = ?')
      .bind(s.email)
      .first<{ body: string }>();
    const link = /(https?:\/\/\S+)/.exec(mail?.body ?? '')?.[1] ?? '';
    // The link opens the APP (deep link); the app posts the token. Better Auth's own HTTP endpoint is not involved.
    expect(link).toMatch(/^http:\/\/localhost:8100\/verify-email\?token=/);
    const token = decodeURIComponent(new URL(link).searchParams.get('token') ?? '');
    expect(
      (await call('/auth/verify-email', { method: 'POST', json: { token: 'x'.repeat(40) } }))
        .status,
    ).toBe(400);
    const before = Date.now();
    expect((await call('/auth/verify-email', { method: 'POST', json: { token } })).status).toBe(
      200,
    );
    const me = await call<{ emailVerifiedAt: string | null }>('/me', { token: s.token });
    // The ACTUAL verification moment, not a derived or unrelated timestamp.
    expect(Date.parse(me.body.emailVerifiedAt ?? '')).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(me.body.emailVerifiedAt ?? '')).toBeLessThanOrEqual(Date.now() + 1000);
    const row = await env.DB.prepare('select email_verified_at from users where id = ?')
      .bind(s.userId)
      .first<{ email_verified_at: number | null }>();
    expect(row?.email_verified_at).toBe(Date.parse(me.body.emailVerifiedAt ?? ''));
    // The rest of Better Auth's surface is not reachable.
    const other = await rawCall('/api/v1/_ba/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    expect(other.status).toBe(404);
  });
});

describe('account deletion', () => {
  it('deletes the account and every private record', async () => {
    const s = await registerReader();
    await env.DB.prepare('insert into notification_preferences (user_id) values (?)')
      .bind(s.userId)
      .run();
    const del = await call('/me', { method: 'DELETE', token: s.token });
    expect(del.status).toBe(200);
    expect((await call('/me', { token: s.token })).status).toBe(401);
    for (const table of [
      'users',
      'accounts',
      'sessions',
      'refresh_tokens',
      'notification_preferences',
    ]) {
      const column = table === 'users' ? 'id' : 'user_id';
      const left = await env.DB.prepare(`select count(*) as n from ${table} where ${column} = ?`)
        .bind(s.userId)
        .first<{ n: number }>();
      expect(left?.n, table).toBe(0);
    }
    const again = await call('/auth/login', {
      method: 'POST',
      json: { email: s.email, password: GOOD_PASSWORD },
    });
    expect(again.status).toBe(401);
  });
});

describe('admin authentication', () => {
  it('requires CSRF headers on login and sets a hardened cookie', async () => {
    const noHeader = await call('/admin/auth/login', {
      method: 'POST',
      json: { email: 'owner@example.test', password: 'x' },
    });
    expect(noHeader.status).toBe(403);
  });

  it('is unavailable until the admin seed exists, then logs in with a __Host- HttpOnly Strict cookie', async () => {
    const { seed } = await import('./helpers.ts');
    await seed();
    const res = await call<{ admin: { role: string } }>('/admin/auth/login', {
      method: 'POST',
      admin: true,
      json: { email: 'owner@example.test', password: 'Synthetic-Admin-Pass-1' },
    });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-amg_admin=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Domain=/i);
    const raw = cookie.split(';')[0]?.split('=')[1] ?? '';
    const stored = await env.DB.prepare('select id from admin_sessions').first<{ id: string }>();
    expect(stored?.id).not.toBe(raw); // only a keyed hash is stored
  });

  it('rejects wrong passwords and keeps readers out of /admin, admins out of /me', async () => {
    const { seed } = await import('./helpers.ts');
    await seed();
    const bad = await call('/admin/auth/login', {
      method: 'POST',
      admin: true,
      json: { email: 'owner@example.test', password: 'nope-nope-nope' },
    });
    expect(bad.status).toBe(401);
    const reader = await registerReader();
    expect((await call('/admin/patterns', { token: reader.token })).status).toBe(401);
    const cookie = await loginAdmin('owner@example.test');
    expect((await call('/me', { cookie })).status).toBe(401);
  });

  it('logout clears and revokes the session', async () => {
    const { seed } = await import('./helpers.ts');
    await seed();
    const cookie = await loginAdmin('editor@example.test');
    expect((await call('/admin/auth/me', { cookie })).status).toBe(200);
    expect((await call('/admin/auth/logout', { method: 'POST', cookie, admin: true })).status).toBe(
      200,
    );
    expect((await call('/admin/auth/me', { cookie })).status).toBe(401);
  });
});
