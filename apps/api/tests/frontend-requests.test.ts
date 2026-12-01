import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDS, ORIGIN, call, loginAdmin, rawCall, registerReader, seed } from './helpers.ts';

/** Behaviour the frontend session asked to have confirmed and pinned by tests. */

interface ErrorBody {
  error: { code: string; details?: { path: string; message: string }[] };
}

async function verificationToken(): Promise<string> {
  const reader = await registerReader();
  const mail = await env.DB.prepare('select body from email_outbox where to_address = ?')
    .bind(reader.email)
    .first<{ body: string }>();
  return decodeURIComponent(
    new URL(/(https?:\/\/\S+)/.exec(mail?.body ?? '')?.[1] ?? '').searchParams.get('token') ?? '',
  );
}

describe('verify-email failure reasons', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says "invalid" for a token that was never issued', async () => {
    const res = await call<ErrorBody>('/auth/verify-email', {
      method: 'POST',
      json: { token: 'x'.repeat(40) },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect(res.body.error.details?.[0]).toEqual({ path: 'token', message: 'invalid' });
  });

  it('says "expired" for a real token used after its lifetime', async () => {
    const token = await verificationToken();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * 3_600_000 }); // links last 24 h
    const res = await call<ErrorBody>('/auth/verify-email', { method: 'POST', json: { token } });
    expect(res.status).toBe(400);
    expect(res.body.error.details?.[0]).toEqual({ path: 'token', message: 'expired' });
  });
});

describe('archived → draft restore', () => {
  beforeEach(seed);

  it('adminUnpublishPattern returns an archived pattern to draft; delete stays owner-only', async () => {
    const editor = await loginAdmin('editor@example.test');
    const owner = await loginAdmin('owner@example.test');
    const archived = await call<{ status: string }>(`/admin/patterns/${IDS.published}/archive`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(archived.body.status).toBe('archived');
    const restored = await call<{ status: string; publishedAt: string | null }>(
      `/admin/patterns/${IDS.published}/unpublish`,
      { method: 'POST', cookie: editor, admin: true },
    );
    expect(restored.body.status).toBe('draft');
    expect(restored.body.publishedAt).toBeNull();
    expect(
      (
        await call(`/admin/patterns/${IDS.draft}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(`/admin/patterns/${IDS.draft}`, { method: 'DELETE', cookie: owner, admin: true }))
        .status,
    ).toBe(200);
  });
});

describe('refresh 409 means "a rotated token was used while a newer one is valid"', () => {
  it('answers 409 only for an already-rotated token inside the grace window, never for a bad token', async () => {
    const reader = await registerReader();
    const first = await call<{ refreshToken: string }>('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: reader.refreshToken },
    });
    expect(first.status).toBe(200);
    const loser = await call('/auth/refresh', {
      method: 'POST',
      json: { refreshToken: reader.refreshToken },
    });
    expect(loser.status).toBe(409);
    // the session is untouched: the winner's new token still works
    expect(
      (
        await call('/auth/refresh', {
          method: 'POST',
          json: { refreshToken: first.body.refreshToken },
        })
      ).status,
    ).toBe(200);
    // an unknown token is a plain 401
    expect(
      (await call('/auth/refresh', { method: 'POST', json: { refreshToken: 'nope'.repeat(10) } }))
        .status,
    ).toBe(401);
  });
});

describe('cross-origin media upload from the dashboard', () => {
  it('answers the preflight for PUT + Content-Type from the dashboard origin only', async () => {
    const path = '/api/v1/admin/media/uploads/abc/content';
    const ok = await rawCall(path, {
      method: 'OPTIONS',
      headers: {
        origin: ORIGIN,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(ok.headers.get('access-control-allow-methods')).toMatch(/PUT/);
    expect(ok.headers.get('access-control-allow-headers')).toMatch(/Content-Type/i);
    const foreign = await rawCall(path, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'PUT' },
    });
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('exposes Retry-After, X-Request-Id and ETag to allowed cross-origin readers', async () => {
    const res = await rawCall('/api/v1/patterns', { headers: { origin: 'https://localhost' } });
    const exposed = res.headers.get('access-control-expose-headers') ?? '';
    for (const name of ['Retry-After', 'X-Request-Id', 'ETag']) expect(exposed).toContain(name);
  });
});

describe('adminGetMedia (lookup by id)', () => {
  beforeEach(seed);

  it('lets any administrator read a finished asset with its licence and usage', async () => {
    for (const who of ['owner', 'editor', 'analyst'] as const) {
      const cookie = await loginAdmin(`${who}@example.test`);
      const res = await call<{
        id: string;
        license: { status: string };
        usageCount: number;
        variants: { url: string }[];
      }>(`/admin/media/${IDS.mediaCover}`, { cookie });
      expect(res.status, who).toBe(200);
      expect(res.body.id).toBe(IDS.mediaCover);
      expect(res.body.license.status).toBe('confirmed');
      expect(res.body.usageCount).toBeGreaterThan(0);
      expect(res.body.variants[0]?.url).toContain('/api/v1/media/');
    }
  });

  it('shows draft-only media to administrators with its real (unconfirmed) licence', async () => {
    const cookie = await loginAdmin('editor@example.test');
    const res = await call<{ license: { status: string } }>(`/admin/media/${IDS.mediaDraft}`, {
      cookie,
    });
    expect(res.status).toBe(200);
    expect(res.body.license.status).toBe('pending-confirmation');
  });

  it('answers 404 for unknown ids and for uploads that are not finished', async () => {
    const cookie = await loginAdmin('editor@example.test');
    expect(
      (await call('/admin/media/0197a1f0-0000-7000-8000-0000000000ff', { cookie })).status,
    ).toBe(404);
    const target = await call<{ mediaId: string }>('/admin/media/uploads', {
      method: 'POST',
      cookie,
      admin: true,
      json: { fileName: 'wip.png', mimeType: 'image/png', bytes: 100 },
    });
    expect(target.status).toBe(201);
    expect((await call(`/admin/media/${target.body.mediaId}`, { cookie })).status).toBe(404);
  });

  it('requires an administrator: anonymous and reader credentials are refused', async () => {
    const reader = await registerReader();
    expect((await call(`/admin/media/${IDS.mediaCover}`)).status).toBe(401);
    expect((await call(`/admin/media/${IDS.mediaCover}`, { token: reader.token })).status).toBe(
      401,
    );
  });
});
