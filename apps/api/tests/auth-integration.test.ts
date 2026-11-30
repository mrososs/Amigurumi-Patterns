import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/config.ts';
import { createApp } from '../src/app.ts';
import { createPasswordHasher } from '../src/security/password.ts';
import {
  GOOD_PASSWORD,
  IDS,
  ORIGIN,
  call,
  loginAdmin,
  rawCall,
  registerReader,
  seed,
} from './helpers.ts';

/**
 * Integration review of authentication across the real client shapes: Capacitor Android/iOS WebViews, the admin
 * dashboard in a browser, and a same-origin proxy. Nothing here relaxes a security control.
 */

describe('Capacitor (Android / iOS) origins', () => {
  // Capacitor serves the web app from https://localhost (Android, default androidScheme "https") or capacitor://localhost (iOS).
  it.each(['https://localhost', 'capacitor://localhost'])(
    'allows the app origin %s for bearer-token API calls',
    async (origin) => {
      const res = await rawCall('/api/v1/patterns', { headers: { origin } });
      expect(res.headers.get('access-control-allow-origin')).toBe(origin);
      expect(res.headers.get('access-control-allow-credentials')).toBeNull(); // the app never needs cookies
    },
  );

  it('answers the preflight the Android WebView sends for Authorization + JSON requests', async () => {
    const res = await rawCall('/api/v1/me', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://localhost',
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://localhost');
    expect(res.headers.get('access-control-allow-headers')).toMatch(/Authorization/i);
    expect(res.headers.get('access-control-allow-methods')).toMatch(/PATCH/);
  });

  it('does NOT allow look-alike or cleartext origins that are not configured', async () => {
    for (const origin of [
      'http://localhost',
      'https://localhost:8443',
      'https://localhost.evil.example',
      'capacitor://localhost.evil.example',
      'null',
      'file://',
    ]) {
      const res = await rawCall('/api/v1/patterns', { headers: { origin } });
      expect(res.headers.get('access-control-allow-origin'), origin).toBeNull();
    }
  });

  it('a mobile reader session works end to end with a bearer token and no cookie', async () => {
    const reader = await registerReader();
    const res = await rawCall('/api/v1/me', {
      headers: { origin: 'https://localhost', authorization: `Bearer ${reader.token}` },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull(); // readers never receive cookies
  });

  it('refuses admin operations from the app origin even with valid-looking headers', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    const res = await call('/admin/patterns', {
      method: 'POST',
      cookie,
      headers: { origin: 'https://localhost', 'x-amigurumi-client': 'admin' },
      json: {},
    });
    expect(res.status).toBe(403); // the app origin is allowed to READ the API, not to drive the admin cookie
  });
});

describe('admin browser cookie and CSRF', () => {
  it('the session cookie is __Host- prefixed, HttpOnly, Secure, SameSite=Strict, host-only, scoped to /', async () => {
    await seed();
    const res = await call('/admin/auth/login', {
      method: 'POST',
      admin: true,
      json: { email: 'owner@example.test', password: 'Synthetic-Admin-Pass-1' },
    });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-amg_admin=[A-Za-z0-9_-]{40,}/);
    for (const attr of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i, /Path=\//, /Max-Age=\d+/])
      expect(cookie).toMatch(attr);
    expect(cookie).not.toMatch(/Domain=/i);
  });

  it('a mutation with a valid cookie from a foreign origin is refused, even with the custom header', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    const res = await call('/admin/settings', {
      method: 'PATCH',
      cookie,
      headers: { origin: 'https://evil.example', 'x-amigurumi-client': 'admin' },
      json: { voiceReaderEnabled: false },
    });
    expect(res.status).toBe(403);
    expect(
      (await call<{ voiceReaderEnabled: boolean }>('/admin/settings', { cookie })).body
        .voiceReaderEnabled,
    ).toBe(true); // unchanged
  });

  it('a "simple" cross-site form post (no custom header, text/plain) cannot mutate anything', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    const res = await rawCall('/api/v1/admin/settings', {
      method: 'PATCH',
      headers: { cookie, origin: 'https://evil.example', 'content-type': 'text/plain' },
      body: '{"voiceReaderEnabled":false}',
    });
    expect([403, 415]).toContain(res.status);
  });

  it('a foreign page can neither read admin data (no CORS grant) nor send credentials', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    const res = await rawCall('/api/v1/admin/patterns', {
      headers: { cookie, origin: 'https://evil.example' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('works without an Origin header (non-browser tools) only when the custom header is present', async () => {
    await seed();
    const cookie = await loginAdmin('owner@example.test');
    expect(
      (
        await call('/admin/settings', {
          method: 'PATCH',
          cookie,
          headers: { 'x-amigurumi-client': 'admin' },
          json: { voiceReaderEnabled: true },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call('/admin/settings', {
          method: 'PATCH',
          cookie,
          json: { voiceReaderEnabled: true },
        })
      ).status,
    ).toBe(403);
  });

  it('survives a same-origin proxy: cookies, CSRF headers and the Origin of the dashboard pass through unchanged', async () => {
    // A same-origin proxy forwards /api/* from the dashboard's own origin to the API. The browser then sees ONE origin,
    // so SameSite=Strict and the __Host- cookie work, and the API still sees the dashboard Origin it allow-lists.
    await seed();
    const app = createApp();
    const viaProxy = (path: string, init: RequestInit) =>
      app.request(`https://proxy.invalid${path}`, init, env);
    const login = await viaProxy('/api/v1/admin/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-amigurumi-client': 'admin',
        origin: ORIGIN,
        'cf-connecting-ip': '10.20.0.1',
      },
      body: JSON.stringify({ email: 'owner@example.test', password: 'Synthetic-Admin-Pass-1' }),
    });
    expect(login.status).toBe(200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    const me = await viaProxy('/api/v1/admin/auth/me', {
      headers: { cookie, origin: ORIGIN, 'cf-connecting-ip': '10.20.0.1' },
    });
    expect(me.status).toBe(200);
    const blocked = await viaProxy('/api/v1/admin/settings', {
      method: 'PATCH',
      headers: {
        cookie,
        'content-type': 'application/json',
        origin: 'https://proxy.invalid',
        'x-amigurumi-client': 'admin',
      },
      body: '{}',
    });
    expect(blocked.status).toBe(403); // the proxy's own host is not an allowed origin unless configured
  });
});

describe('password hashing', () => {
  const iterations = 10_000;
  const pepper = 'unit-test-pepper-0123456789abcdef0123456789';

  it('salts every hash and never repeats it', async () => {
    const h = createPasswordHasher(iterations, pepper);
    expect(await h.hash(GOOD_PASSWORD)).not.toBe(await h.hash(GOOD_PASSWORD));
  });

  it('verifies the right password and rejects wrong, empty and truncated ones', async () => {
    const h = createPasswordHasher(iterations, pepper);
    const hash = await h.hash(GOOD_PASSWORD);
    expect(await h.verify({ hash, password: GOOD_PASSWORD })).toBe(true);
    for (const bad of [
      '',
      'wrong-password',
      GOOD_PASSWORD.slice(0, -1),
      `${GOOD_PASSWORD} `,
      GOOD_PASSWORD.toUpperCase(),
    ]) {
      expect(await h.verify({ hash, password: bad }), JSON.stringify(bad)).toBe(false);
    }
  });

  it('a stolen database alone is useless: the pepper is required to verify', async () => {
    const hash = await createPasswordHasher(iterations, pepper).hash(GOOD_PASSWORD);
    expect(
      await createPasswordHasher(iterations, 'a-different-pepper-0123456789abcdef012345').verify({
        hash,
        password: GOOD_PASSWORD,
      }),
    ).toBe(false);
    expect(await createPasswordHasher(iterations).verify({ hash, password: GOOD_PASSWORD })).toBe(
      false,
    ); // no pepper configured
  });

  it('rejects malformed hashes and iteration counts above the platform cap (no CPU-burn attack via the database)', async () => {
    const h = createPasswordHasher(iterations, pepper);
    for (const hash of [
      '',
      'plaintext',
      'pbkdf2-sha256$x$y$z',
      'pbkdf2-sha256-p1$100001$AAAA$BBBB',
      'pbkdf2-sha256-p1$0$AAAA$BBBB',
      'md5$1$a$b',
    ]) {
      expect(await h.verify({ hash, password: GOOD_PASSWORD }), hash).toBe(false);
    }
  });

  it('normalises Unicode so the same password typed on any keyboard verifies', async () => {
    const h = createPasswordHasher(iterations, pepper);
    const hash = await h.hash('pässwörd-Ünïcode-123');
    expect(await h.verify({ hash, password: 'pässwörd-Ünïcode-123' })).toBe(true); // decomposed form
  });

  it('flags legacy and lower-iteration hashes for upgrade', async () => {
    const current = createPasswordHasher(100_000, pepper);
    expect(
      current.needsUpgrade(await createPasswordHasher(100_000, pepper).hash('x'.repeat(12))),
    ).toBe(false);
    expect(
      current.needsUpgrade(await createPasswordHasher(10_000, pepper).hash('x'.repeat(12))),
    ).toBe(true);
    expect(current.needsUpgrade(await createPasswordHasher(100_000).hash('x'.repeat(12)))).toBe(
      true,
    );
  });

  it('stores readers’ passwords peppered and enforces the 10-character policy at the edge', async () => {
    const reader = await registerReader();
    const row = await env.DB.prepare('select password from accounts where user_id = ?')
      .bind(reader.userId)
      .first<{ password: string }>();
    expect(row?.password).toMatch(/^pbkdf2-sha256-p1\$/);
    const short = await call('/auth/register', {
      method: 'POST',
      json: {
        email: 'short@example.test',
        password: 'only9char',
        displayName: 'S',
        locale: 'en',
        acceptedTerms: true,
      },
    });
    expect(short.status).toBe(400);
    const ten = await call('/auth/register', {
      method: 'POST',
      json: {
        email: 'ten@example.test',
        password: '10chars-ok',
        displayName: 'T',
        locale: 'en',
        acceptedTerms: true,
      },
    });
    expect(ten.status).toBe(201);
  });
});

describe('configuration safety', () => {
  it('requires a pepper outside local and forbids a rate-limit multiplier in production', () => {
    const base = { ...env, ENVIRONMENT: 'staging' };
    expect(() => loadConfig({ ...base, PASSWORD_PEPPER: undefined })).toThrow(/PASSWORD_PEPPER/);
    expect(() =>
      loadConfig({ ...base, ENVIRONMENT: 'production', RATE_LIMIT_MULTIPLIER: '5' }),
    ).toThrow(/RATE_LIMIT_MULTIPLIER/);
    expect(() =>
      loadConfig({ ...base, ENVIRONMENT: 'production', RATE_LIMIT_MULTIPLIER: '1' }),
    ).not.toThrow();
    expect(() => loadConfig({ ...base, RATE_LIMIT_MULTIPLIER: '99' })).toThrow();
  });

  it('never lets the mobile app origins into the admin origin list', () => {
    for (const origin of ['https://localhost', 'capacitor://localhost', '*'])
      expect(() => loadConfig({ ...env, ADMIN_ALLOWED_ORIGINS: origin }), origin).toThrow(
        /ADMIN_ALLOWED_ORIGINS/,
      );
    expect(() =>
      loadConfig({ ...env, ADMIN_ALLOWED_ORIGINS: 'https://admin.example.test' }),
    ).not.toThrow();
  });

  it('refuses to enable real email or push without everything they need', () => {
    expect(() => loadConfig({ ...env, EMAIL_DELIVERY_ENABLED: 'true' })).toThrow();
    expect(() =>
      loadConfig({
        ...env,
        EMAIL_MODE: 'resend',
        EMAIL_DELIVERY_ENABLED: 'true',
        RESEND_API_KEY: 'k',
        EMAIL_FROM: 'a@b.co',
      }),
    ).toThrow(/EMAIL_ALLOWED_RECIPIENTS/);
    expect(() => loadConfig({ ...env, PUSH_DELIVERY_ENABLED: 'true' })).toThrow();
    expect(() =>
      loadConfig({
        ...env,
        EMAIL_MODE: 'resend',
        EMAIL_DELIVERY_ENABLED: 'true',
        RESEND_API_KEY: 'k',
        EMAIL_FROM: 'a@b.co',
        EMAIL_ALLOWED_RECIPIENTS: '@example.test',
      }),
    ).not.toThrow();
  });
});

describe('rate limiting multiplier (staging) keeps per-account limits strict', () => {
  it('scales the per-IP limit but never the per-account limit', async () => {
    const scaled = { ...env, RATE_LIMIT_MULTIPLIER: '3' };
    const app = createApp();
    const login = (email: string, ip: string) =>
      app.request(
        'http://localhost:8787/api/v1/auth/login',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
          body: JSON.stringify({ email, password: 'wrong-password-xx' }),
        },
        scaled,
      );
    // per IP: limit 10 x 3 = 30 distinct accounts from one address are allowed...
    const perIp: number[] = [];
    for (let i = 0; i < 31; i += 1)
      perIp.push((await login(`ip-${i}@example.test`, '10.30.0.1')).status);
    expect(perIp.slice(0, 30).every((s) => s === 401)).toBe(true);
    expect(perIp[30]).toBe(429);
    // ...but ONE account is still capped at 10 attempts no matter how many addresses are used
    const perAccount: number[] = [];
    for (let i = 0; i < 12; i += 1)
      perAccount.push((await login('victim@example.test', `10.31.0.${i}`)).status);
    expect(perAccount.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(perAccount.slice(10)).toEqual([429, 429]);
    expect(IDS.owner).toBeTruthy();
  });
});
