import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GOOD_PASSWORD,
  ORIGIN,
  call,
  loginAdmin,
  rawCall,
  registerReader,
  seed,
  uniqueEmail,
} from './helpers.ts';

describe('response hardening', () => {
  it('sets security headers on every response, including errors', async () => {
    for (const res of [
      await rawCall('/health'),
      await rawCall('/api/v1/patterns'),
      await rawCall('/nope'),
    ]) {
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(res.headers.get('x-request-id')).toMatch(/^req_/);
    }
  });

  it('answers unknown routes with the contract error shape, never an HTML page', async () => {
    const res = await rawCall('/api/v1/definitely/not/here');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toMatchObject({
      error: { code: 'not_found', requestId: expect.stringMatching(/^req_/) as string },
    });
  });

  it('marks private responses no-store and public catalogue responses cacheable', async () => {
    await seed();
    const reader = await registerReader();
    expect((await call('/me', { token: reader.token })).headers.get('cache-control')).toBe(
      'no-store',
    );
    expect(
      (
        await call('/admin/patterns', { cookie: await loginAdmin('owner@example.test') })
      ).headers.get('cache-control'),
    ).toBe('no-store');
    expect((await call('/patterns')).headers.get('cache-control')).toContain('public');
    expect((await call('/me')).headers.get('cache-control')).toBe('no-store'); // errors too
  });

  it('does not reflect a hostile request id into logs or headers', async () => {
    const res = await rawCall('/health', {
      headers: { 'x-request-id': '<script>alert(1)</script>' },
    });
    expect(res.headers.get('x-request-id')).toMatch(/^req_[0-9a-f]{32}$/);
  });

  it('health and readiness reveal nothing about configuration or versions', async () => {
    const health = JSON.stringify(await (await rawCall('/health')).json());
    const ready = JSON.stringify(await (await rawCall('/ready')).json());
    for (const text of [health, ready]) {
      expect(text).not.toMatch(
        /database_id|secret|key|token|version|account|local|staging|production/i,
      );
    }
  });
});

describe('CORS', () => {
  it('echoes only allow-listed origins and never uses a wildcard', async () => {
    const ok = await rawCall('/api/v1/patterns', { headers: { origin: ORIGIN } });
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(ok.headers.get('access-control-allow-credentials')).toBeNull(); // credentials only on /admin
    const evil = await rawCall('/api/v1/patterns', { headers: { origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    expect(ok.headers.get('vary')).toContain('Origin');
  });

  it('allows credentials for admin routes from allowed origins only', async () => {
    const ok = await rawCall('/api/v1/admin/patterns', { headers: { origin: ORIGIN } });
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    const evil = await rawCall('/api/v1/admin/patterns', {
      headers: { origin: 'https://evil.example' },
    });
    expect(evil.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('answers preflight only for allowed origins', async () => {
    const ok = await rawCall('/api/v1/admin/patterns', {
      method: 'OPTIONS',
      headers: { origin: ORIGIN, 'access-control-request-method': 'POST' },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-headers')).toContain('X-Amigurumi-Client');
    const evil = await rawCall('/api/v1/admin/patterns', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('request validation and limits', () => {
  it('rejects non-JSON content types, malformed JSON and oversized bodies', async () => {
    const wrongType = await call('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{}',
    });
    expect(wrongType.status).toBe(415);
    const malformed = await call('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    expect(malformed.status).toBe(400);
    const big = await call('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_100_000) }),
    });
    expect(big.status).toBe(413);
    expect(big.body).toMatchObject({ error: { code: 'payload_too_large' } });
  });

  it('returns field-level details for validation failures without echoing secrets', async () => {
    const res = await call<{ error: { details: { path: string }[] } }>('/auth/register', {
      method: 'POST',
      json: {
        email: 'not-an-email',
        password: 'tiny9',
        displayName: '',
        locale: 'xx',
        acceptedTerms: true,
      },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual([
      'displayName',
      'email',
      'locale',
      'password',
    ]);
    expect(JSON.stringify(res.body)).not.toContain('tiny9');
  });
});

describe('rate limiting', () => {
  it('limits login attempts per IP and tells the client when to retry', async () => {
    const ip = '203.0.113.7';
    let last = 200;
    let retryAfter: string | null = null;
    for (let i = 0; i < 11; i += 1) {
      const res = await call('/auth/login', {
        method: 'POST',
        ip,
        json: { email: `nobody${i}@example.test`, password: 'whatever-123456' },
      });
      last = res.status;
      retryAfter = res.headers.get('retry-after');
    }
    expect(last).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });

  it('limits attempts per account even when the attacker rotates IPs', async () => {
    const victim = uniqueEmail();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      statuses.push(
        (
          await call('/auth/login', {
            method: 'POST',
            json: { email: victim, password: 'guess-guess-guess' },
          })
        ).status,
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it('locks admin login after repeated failures', async () => {
    await seed();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      statuses.push(
        (
          await call('/admin/auth/login', {
            method: 'POST',
            admin: true,
            json: { email: 'owner@example.test', password: 'wrong-wrong-wrong' },
          })
        ).status,
      );
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses.slice(5)).toEqual([429, 429]);
    // Even the correct password is refused while locked.
    const ok = await call('/admin/auth/login', {
      method: 'POST',
      admin: true,
      json: { email: 'owner@example.test', password: 'Synthetic-Admin-Pass-1' },
    });
    expect(ok.status).toBe(429);
  });
});

describe('safe logging', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    for (const method of ['log', 'error', 'warn', 'info'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '));
      });
    }
  });
  afterEach(() => vi.restoreAllMocks());

  it('never writes passwords, tokens, authorization headers or note text to logs', async () => {
    await seed();
    const email = uniqueEmail();
    const reg = await call<{ tokens: { accessToken: string; refreshToken: string } }>(
      '/auth/register',
      {
        method: 'POST',
        json: {
          email,
          password: GOOD_PASSWORD,
          displayName: 'Logger',
          locale: 'en',
          acceptedTerms: true,
        },
      },
    );
    await call('/auth/login', { method: 'POST', json: { email, password: 'WRONG-password-999' } });
    await call('/auth/forgot-password', { method: 'POST', json: { email } });
    await call('/me/notes/0197a1f0-0000-7000-8000-0000000000aa', {
      method: 'PUT',
      token: reg.body.tokens.accessToken,
      json: {
        patternId: '0197a1f0-0000-7000-8000-00000000b001',
        anchor: {
          blockId: 'b_intro____',
          start: 0,
          end: 1,
          quote: 'C',
          prefix: '',
          suffix: '',
          articleRevision: 1,
        },
        body: 'TOP-SECRET-PRIVATE-NOTE',
        color: 'yellow',
      },
    });
    const log = lines.join('\n');
    expect(log).toContain('"msg":"request"');
    for (const secret of [
      GOOD_PASSWORD,
      'WRONG-password-999',
      reg.body.tokens.accessToken,
      reg.body.tokens.refreshToken,
      'TOP-SECRET-PRIVATE-NOTE',
      'Bearer',
      'authorization',
    ]) {
      expect(log, secret).not.toContain(secret);
    }
    expect(log).not.toContain(email); // no email addresses either
    expect(log).not.toMatch(/\?q=|\?search=/); // query strings (search terms) are not logged
  });
});

describe('cross-environment safety', () => {
  it('is configured with its own secrets and refuses to start with weak ones', async () => {
    const { loadConfig } = await import('../src/config/config.ts');
    expect(() => loadConfig({ ...env, JWT_SIGNING_KEY: 'short' })).toThrow();
    expect(() => loadConfig({ ...env, ENVIRONMENT: 'qa' })).toThrow();
  });
});
