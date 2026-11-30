import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { article, paragraph } from '@amigurumi/article-schema';
import { IDS, call, loginAdmin, rawCall, seed } from './helpers.ts';

/** A valid 1×1 PNG. */
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

interface Target {
  mediaId: string;
  uploadUrl: string;
  headers: Record<string, string>;
}
interface Asset {
  id: string;
  width: number;
  height: number;
  usageCount: number;
  variants: { url: string }[];
  license: { status: string };
}

let editor: string;

beforeEach(async () => {
  await seed();
  editor = await loginAdmin('editor@example.test');
});

async function target(
  bytes = PNG.byteLength,
  mimeType = 'image/png',
  fileName = 'photo.png',
): Promise<Target> {
  const res = await call<Target>('/admin/media/uploads', {
    method: 'POST',
    cookie: editor,
    admin: true,
    json: { fileName, mimeType, bytes },
  });
  expect(res.status).toBe(201);
  return res.body;
}

const pathOf = (url: string) => new URL(url).pathname + new URL(url).search;

async function upload(t: Target, body: BodyInit = PNG, type = 'image/png'): Promise<Response> {
  return rawCall(pathOf(t.uploadUrl), {
    method: 'PUT',
    headers: { 'content-type': type, 'cf-connecting-ip': '10.1.1.1' },
    body,
  });
}

const complete = (id: string) =>
  call<Asset>(`/admin/media/${id}/complete`, {
    method: 'POST',
    cookie: editor,
    admin: true,
    json: {
      altText: { en: 'A tiny test image', ar: 'صورة اختبار' },
      licenseStatus: 'confirmed',
      licenseSource: 'synthetic',
    },
  });

describe('upload flow', () => {
  it('uploads, verifies and stores an image with dimensions read from its content', async () => {
    const t = await target();
    expect((await upload(t)).status).toBe(200);
    const done = await complete(t.mediaId);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ width: 1, height: 1, usageCount: 0 });
    const key = await env.DB.prepare('select r2_key from media_assets where id = ?')
      .bind(t.mediaId)
      .first<{ r2_key: string }>();
    expect(key?.r2_key).toMatch(/^media\/\d{4}\/[0-9a-f-]{36}\.png$/); // safe generated key, never the user's file name
    expect(await env.MEDIA?.head(key?.r2_key ?? '')).not.toBeNull();
    const list = await call<{ items: Asset[] }>('/admin/media', { cookie: editor });
    expect(list.body.items.map((a) => a.id)).toContain(t.mediaId);
  });

  it('never uses a path-traversing file name for storage', async () => {
    const t = await target(PNG.byteLength, 'image/png', '../../etc/passwd.png');
    const row = await env.DB.prepare('select r2_key, file_name from media_assets where id = ?')
      .bind(t.mediaId)
      .first<{ r2_key: string; file_name: string }>();
    expect(row?.r2_key).not.toContain('..');
    expect(row?.file_name).toBe('passwd.png');
  });

  it('rejects files that are not images of the declared type', async () => {
    const t = await target(20, 'image/png');
    const res = await upload(
      t,
      new TextEncoder().encode('<script>alert(1)</script>'.padEnd(20, ' ')).slice(0, 20),
    );
    expect(res.status).toBe(400);
    const html = await target(PNG.byteLength, 'image/png');
    const lie = new Uint8Array(PNG.byteLength).fill(0x20);
    expect((await upload(html, lie)).status).toBe(400);
    expect(await env.MEDIA?.list().then((l) => l.objects.length)).toBe(0);
  });

  it('rejects size mismatches, wrong content types, oversized declarations and unsupported types', async () => {
    const t = await target(PNG.byteLength + 5);
    expect((await upload(t)).status).toBe(413);
    const t2 = await target();
    expect((await upload(t2, PNG, 'image/jpeg')).status).toBe(415);
    const tooBig = await call('/admin/media/uploads', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { fileName: 'x.png', mimeType: 'image/png', bytes: 11 * 1024 * 1024 },
    });
    expect(tooBig.status).toBe(400);
    const svg = await call('/admin/media/uploads', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { fileName: 'x.svg', mimeType: 'image/svg+xml', bytes: 100 },
    });
    expect(svg.status).toBe(400);
  });

  it('refuses forged, tampered and expired upload links', async () => {
    const t = await target();
    const url = new URL(t.uploadUrl);
    const forged = `${url.pathname}?expires=${url.searchParams.get('expires')}&signature=${'0'.repeat(64)}`;
    expect(
      (
        await rawCall(forged, {
          method: 'PUT',
          headers: { 'content-type': 'image/png' },
          body: PNG,
        })
      ).status,
    ).toBe(403);
    const other = await target();
    const swapped = `${new URL(other.uploadUrl).pathname}?${url.searchParams.toString()}`;
    expect(
      (
        await rawCall(swapped, {
          method: 'PUT',
          headers: { 'content-type': 'image/png' },
          body: PNG,
        })
      ).status,
    ).toBe(403);
    const expired = `${url.pathname}?expires=${Date.now() - 1000}&signature=${url.searchParams.get('signature')}`;
    expect(
      (
        await rawCall(expired, {
          method: 'PUT',
          headers: { 'content-type': 'image/png' },
          body: PNG,
        })
      ).status,
    ).toBe(403);
  });

  it('cannot complete an upload that never happened, or someone else’s upload', async () => {
    const t = await target();
    expect((await complete(t.mediaId)).status).toBe(400);
    await upload(t);
    const owner = await loginAdmin('owner@example.test');
    const theirs = await call(`/admin/media/${t.mediaId}/complete`, {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: { altText: {}, licenseStatus: 'confirmed', licenseSource: 's' },
    });
    expect(theirs.status).toBe(404);
    expect((await complete(t.mediaId)).status).toBe(200);
    expect((await complete(t.mediaId)).status).toBe(409);
  });

  it('requires an administrator with write access', async () => {
    const analyst = await loginAdmin('analyst@example.test');
    const res = await call('/admin/media/uploads', {
      method: 'POST',
      cookie: analyst,
      admin: true,
      json: { fileName: 'a.png', mimeType: 'image/png', bytes: 10 },
    });
    expect(res.status).toBe(403);
    expect(
      (
        await call('/admin/media/uploads', {
          method: 'POST',
          json: { fileName: 'a.png', mimeType: 'image/png', bytes: 10 },
        })
      ).status,
    ).toBe(401);
  });
});

describe('media access control', () => {
  async function stored(): Promise<string> {
    const t = await target();
    await upload(t);
    await complete(t.mediaId);
    return t.mediaId;
  }

  it('serves unpublished media to administrators only, and answers 404 to everyone else', async () => {
    const id = await stored();
    expect((await rawCall(`/api/v1/media/${id}`)).status).toBe(404);
    const admin = await rawCall(`/api/v1/media/${id}`, { headers: { cookie: editor } });
    expect(admin.status).toBe(200);
    expect(admin.headers.get('cache-control')).toBe('private, no-store');
    expect(admin.headers.get('content-type')).toBe('image/png');
    expect(admin.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await admin.arrayBuffer())).toEqual(PNG);
  });

  it('serves media of a published pattern publicly with a cache policy, and withdraws it on unpublish', async () => {
    const id = await stored();
    const created = await call<{ id: string }>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: {
        slug: 'with-image',
        locale: 'en',
        title: 'With image',
        summary: 's',
        coverMediaId: id,
        categoryId: IDS.catAnimals,
        tagIds: [],
        difficulty: 'easy',
        designer: { name: 'D', url: null },
        credits: [],
        protected: true,
        article: article([paragraph('a', 'text')], 1),
      },
    });
    expect((await rawCall(`/api/v1/media/${id}`)).status).toBe(404); // still a draft
    await call(`/admin/patterns/${created.body.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    const pub = await rawCall(`/api/v1/media/${id}`);
    expect(pub.status).toBe(200);
    expect(pub.headers.get('cache-control')).toBe('public, no-cache');
    expect(pub.headers.get('etag')).toMatch(/^"[0-9a-f-]+-\d+"$/);
    const detail = await call<{ cover: { variants: { url: string }[] } }>(
      `/patterns/${created.body.id}`,
    );
    expect(detail.body.cover.variants[0]?.url).toContain(`/api/v1/media/${id}`);
    await call(`/admin/patterns/${created.body.id}/unpublish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect((await rawCall(`/api/v1/media/${id}`)).status).toBe(404);
  });

  it('does not serve pending (unverified) uploads even to administrators', async () => {
    const t = await target();
    await upload(t);
    expect(
      (await rawCall(`/api/v1/media/${t.mediaId}`, { headers: { cookie: editor } })).status,
    ).toBe(404);
  });

  it('protects the seeded draft cover', async () => {
    expect((await rawCall(`/api/v1/media/${IDS.mediaDraft}`)).status).toBe(404);
  });
});

describe('metadata and safe deletion', () => {
  it('updates alt text and licence status and records the change', async () => {
    const t = await target();
    await upload(t);
    await complete(t.mediaId);
    const res = await call<Asset>(`/admin/media/${t.mediaId}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: { licenseStatus: 'blocked', altText: { en: 'Changed' } },
    });
    expect(res.body.license.status).toBe('blocked');
    const blocked = await call<{ items: Asset[] }>('/admin/media?license=blocked', {
      cookie: editor,
    });
    expect(blocked.body.items).toHaveLength(1);
  });

  it('refuses to delete media that is in use, and removes unused media from R2', async () => {
    expect(
      (
        await call(`/admin/media/${IDS.mediaCover}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(409);
    const t = await target();
    await upload(t);
    await complete(t.mediaId);
    const key =
      (
        await env.DB.prepare('select r2_key from media_assets where id = ?')
          .bind(t.mediaId)
          .first<{ r2_key: string }>()
      )?.r2_key ?? '';
    expect(
      (await call(`/admin/media/${t.mediaId}`, { method: 'DELETE', cookie: editor, admin: true }))
        .status,
    ).toBe(200);
    expect(await env.MEDIA?.head(key)).toBeNull();
  });

  it('answers 503 (not a crash) where R2 is not enabled', async () => {
    const noR2 = { ...env, MEDIA: undefined } as typeof env;
    const { createApp } = await import('../src/app.ts');
    const res = await createApp().request(
      'http://localhost:8787/api/v1/admin/media/uploads',
      {
        method: 'POST',
        headers: {
          cookie: editor,
          'content-type': 'application/json',
          'x-amigurumi-client': 'admin',
          origin: 'http://localhost:4200',
          'cf-connecting-ip': '10.8.8.8',
        },
        body: JSON.stringify({ fileName: 'a.png', mimeType: 'image/png', bytes: 10 }),
      },
      noR2,
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'unavailable' } });
  });
});
