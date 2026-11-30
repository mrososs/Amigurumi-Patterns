import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { article, paragraph } from '@amigurumi/article-schema';
import { createPasswordHasher } from '../src/security/password.ts';
import { exifOrientation } from '../src/services/image-clean.ts';
import { runScheduled } from '../src/services/scheduled.ts';
import { contains, jpegWithGps, PNG, SECRET } from './fixtures.ts';
import {
  IDS,
  SYNTHETIC_ADMIN_PASSWORD,
  call,
  loginAdmin,
  rawCall,
  registerReader,
  seed,
} from './helpers.ts';

let editor: string;
let owner: string;
let analyst: string;

beforeEach(async () => {
  await seed();
  editor = await loginAdmin('editor@example.test');
  owner = await loginAdmin('owner@example.test');
  analyst = await loginAdmin('analyst@example.test');
});

const pathOf = (url: string) => new URL(url).pathname + new URL(url).search;

/** The real admin upload flow: target → PUT bytes → complete. */
async function adminUpload(
  cookie: string,
  bytes: Uint8Array,
  mime: 'image/jpeg' | 'image/png' = 'image/png',
  license = 'confirmed',
) {
  const target = await call<{ mediaId: string; uploadUrl: string }>('/admin/media/uploads', {
    method: 'POST',
    cookie,
    admin: true,
    json: { fileName: 'photo', mimeType: mime, bytes: bytes.byteLength },
  });
  expect(target.status).toBe(201);
  const put = await rawCall(pathOf(target.body.uploadUrl), {
    method: 'PUT',
    headers: { 'content-type': mime },
    body: bytes,
  });
  expect(put.status).toBe(200);
  const done = await call<{ width: number; bytes: number }>(
    `/admin/media/${target.body.mediaId}/complete`,
    {
      method: 'POST',
      cookie,
      admin: true,
      json: { altText: { en: 'synthetic' }, licenseStatus: license, licenseSource: 'synthetic' },
    },
  );
  expect(done.status).toBe(200);
  return { id: target.body.mediaId, bytes: done.body.bytes };
}

const stored = async (mediaId: string) => {
  const row = await env.DB.prepare('select r2_key, bytes from media_assets where id = ?')
    .bind(mediaId)
    .first<{ r2_key: string; bytes: number }>();
  const object = await env.MEDIA?.get(row?.r2_key ?? '');
  return { row, bytes: object ? new Uint8Array(await object.arrayBuffer()) : new Uint8Array() };
};

const newPattern = (cover: string, slug = 'media-pattern') => ({
  slug,
  locale: 'en',
  title: 'Media pattern',
  summary: 's',
  coverMediaId: cover,
  categoryId: IDS.catAnimals,
  tagIds: [],
  difficulty: 'easy',
  designer: { name: 'D', url: null },
  credits: [],
  protected: true,
  article: article([paragraph('a', 'text')], 1),
});

describe('image metadata removal through the real upload flow', () => {
  it('stores no EXIF/GPS/XMP/comment data, keeps orientation, and records the stored size', async () => {
    const original = jpegWithGps(6);
    expect(contains(original, SECRET)).toBe(true);
    const { id, bytes } = await adminUpload(editor, original, 'image/jpeg');
    const file = await stored(id);
    expect(contains(file.bytes, SECRET)).toBe(false);
    expect(contains(file.bytes, 'xmpmeta')).toBe(false);
    expect(file.bytes.byteLength).toBeLessThan(original.byteLength);
    expect(bytes).toBe(file.bytes.byteLength);
    expect(file.row?.bytes).toBe(file.bytes.byteLength);
    const i = file.bytes.findIndex((_, k) => file.bytes[k] === 0xff && file.bytes[k + 1] === 0xe1);
    const len = ((file.bytes[i + 2] ?? 0) << 8) | (file.bytes[i + 3] ?? 0);
    expect(exifOrientation(file.bytes.subarray(i + 4, i + 2 + len))).toBe(6);
  });

  it('serves the cleaned bytes to administrators too (the original never leaves the Worker)', async () => {
    const { id } = await adminUpload(editor, jpegWithGps(1), 'image/jpeg');
    const res = await rawCall(`/api/v1/media/${id}`, { headers: { cookie: editor } });
    expect(res.status).toBe(200);
    expect(contains(new Uint8Array(await res.arrayBuffer()), SECRET)).toBe(false);
  });
});

describe('media delivery, caching and withdrawal', () => {
  async function published() {
    const { id } = await adminUpload(editor, PNG);
    const created = await call<{ id: string }>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern(id),
    });
    await call(`/admin/patterns/${created.body.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    return { mediaId: id, patternId: created.body.id };
  }

  it('revalidates with an ETag (304) while published, and withdraws immediately on unpublish', async () => {
    const { mediaId, patternId } = await published();
    const first = await rawCall(`/api/v1/media/${mediaId}`);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('public, no-cache');
    const etag = first.headers.get('etag') ?? '';
    const again = await rawCall(`/api/v1/media/${mediaId}`, { headers: { 'if-none-match': etag } });
    expect(again.status).toBe(304);
    expect((await again.arrayBuffer()).byteLength).toBe(0);
    // A cache holding this ETag is NOT allowed to keep serving it: revalidation re-checks publication.
    await call(`/admin/patterns/${patternId}/unpublish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    const revalidate = await rawCall(`/api/v1/media/${mediaId}`, {
      headers: { 'if-none-match': etag },
    });
    expect(revalidate.status).toBe(404);
    expect(revalidate.headers.get('cache-control')).toBe('no-store');
  });

  it('never lets private draft media into a shared cache', async () => {
    const { id } = await adminUpload(editor, PNG);
    const anonymous = await rawCall(`/api/v1/media/${id}`);
    expect(anonymous.status).toBe(404);
    expect(anonymous.headers.get('cache-control')).toBe('no-store');
    const admin = await rawCall(`/api/v1/media/${id}`, { headers: { cookie: editor } });
    expect(admin.status).toBe(200);
    expect(admin.headers.get('cache-control')).toBe('private, no-store');
    // an admin's conditional request for a draft is never answered with 304 either
    const conditional = await rawCall(`/api/v1/media/${id}`, {
      headers: { cookie: editor, 'if-none-match': admin.headers.get('etag') ?? '' },
    });
    expect(conditional.status).toBe(200);
    expect(admin.headers.get('vary')).toMatch(/Cookie/i);
  });
});

describe('replacement and orphaned media clean-up', () => {
  it('lists unused assets after a cover is replaced, and deletes only those', async () => {
    const a = await adminUpload(editor, PNG);
    const b = await adminUpload(editor, PNG);
    const created = await call<{ id: string }>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern(a.id),
    });
    expect(
      (
        await call<{ items: { id: string }[] }>('/admin/media?unused=true', { cookie: editor })
      ).body.items.map((m) => m.id),
    ).toContain(b.id);
    expect(
      (
        await call<{ items: { id: string }[] }>('/admin/media?unused=true', { cookie: editor })
      ).body.items.map((m) => m.id),
    ).not.toContain(a.id);

    const swap = await call(`/admin/patterns/${created.body.id}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, coverMediaId: b.id },
    });
    expect(swap.status).toBe(200);
    const unused = (
      await call<{ items: { id: string }[] }>('/admin/media?unused=true', { cookie: editor })
    ).body.items.map((m) => m.id);
    expect(unused).toContain(a.id);
    expect(unused).not.toContain(b.id);

    expect(
      (await call(`/admin/media/${b.id}`, { method: 'DELETE', cookie: editor, admin: true }))
        .status,
    ).toBe(409);
    const old = await stored(a.id);
    expect(
      (await call(`/admin/media/${a.id}`, { method: 'DELETE', cookie: editor, admin: true }))
        .status,
    ).toBe(200);
    expect(await env.MEDIA?.head(old.row?.r2_key ?? '')).toBeNull();
  });

  it('the scheduled job removes abandoned uploads (and their files) but never finished assets', async () => {
    const target = await call<{ mediaId: string; uploadUrl: string }>('/admin/media/uploads', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { fileName: 'a.png', mimeType: 'image/png', bytes: PNG.byteLength },
    });
    await rawCall(pathOf(target.body.uploadUrl), {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: PNG,
    });
    const done = await adminUpload(editor, PNG);
    const key =
      (
        await env.DB.prepare('select r2_key from media_assets where id = ?')
          .bind(target.body.mediaId)
          .first<{ r2_key: string }>()
      )?.r2_key ?? '';
    expect(await env.MEDIA?.head(key)).not.toBeNull();

    await runScheduled(env); // not old enough yet
    expect(
      await env.DB.prepare('select count(*) as n from media_assets where id = ?')
        .bind(target.body.mediaId)
        .first<{ n: number }>(),
    ).toEqual({ n: 1 });

    await env.DB.prepare(
      "update media_assets set created_at = '2000-01-01T00:00:00.000Z' where id = ?",
    )
      .bind(target.body.mediaId)
      .run();
    await runScheduled(env);
    expect(
      await env.DB.prepare('select count(*) as n from media_assets where id = ?')
        .bind(target.body.mediaId)
        .first<{ n: number }>(),
    ).toEqual({ n: 0 });
    expect(await env.MEDIA?.head(key)).toBeNull();
    expect(
      await env.DB.prepare('select count(*) as n from media_assets where id = ?')
        .bind(done.id)
        .first<{ n: number }>(),
    ).toEqual({ n: 1 });
  });
});

describe('reader avatar', () => {
  const putAvatar = (token: string, bytes: Uint8Array, type: string) =>
    rawCall('/api/v1/me/avatar', {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': type },
      body: bytes,
    });
  const getAvatar = (token?: string) =>
    rawCall('/api/v1/me/avatar', { headers: token ? { authorization: `Bearer ${token}` } : {} });

  it('uploads, strips metadata, returns the user with an avatar id, and serves the owner only', async () => {
    const alice = await registerReader();
    const bob = await registerReader();
    const res = await putAvatar(alice.token, jpegWithGps(1), 'image/jpeg');
    expect(res.status).toBe(200);
    const user = (await res.json()) as { avatarMediaId: string | null };
    expect(user.avatarMediaId).toMatch(/^[0-9a-f-]{36}$/);

    const mine = await getAvatar(alice.token);
    expect(mine.status).toBe(200);
    expect(mine.headers.get('cache-control')).toBe('private, no-store');
    expect(mine.headers.get('content-type')).toBe('image/jpeg');
    expect(contains(new Uint8Array(await mine.arrayBuffer()), SECRET)).toBe(false);

    expect((await getAvatar(bob.token)).status).toBe(404); // bob has none; he can never read alice's
    expect((await getAvatar()).status).toBe(401);
    expect((await rawCall(`/api/v1/media/${user.avatarMediaId}`)).status).toBe(404); // not served as library media
    expect(
      (await call<{ avatarMediaId: string }>('/me', { token: alice.token })).body.avatarMediaId,
    ).toBe(user.avatarMediaId);
    expect(
      (await call<{ avatarMediaId: string | null }>('/me', { token: bob.token })).body
        .avatarMediaId,
    ).toBeNull();
  });

  it('replaces the previous image (one object, one row) and removes it on delete', async () => {
    const alice = await registerReader();
    await putAvatar(alice.token, jpegWithGps(1), 'image/jpeg');
    await putAvatar(alice.token, PNG, 'image/png');
    expect((await env.MEDIA?.list({ prefix: 'avatars/' }))?.objects.length).toBe(1);
    expect(
      await env.DB.prepare('select count(*) as n from user_avatars').first<{ n: number }>(),
    ).toEqual({ n: 1 });
    expect((await getAvatar(alice.token)).headers.get('content-type')).toBe('image/png');

    const del = await call<{ avatarMediaId: string | null }>('/me/avatar', {
      method: 'DELETE',
      token: alice.token,
    });
    expect(del.body.avatarMediaId).toBeNull();
    expect((await env.MEDIA?.list({ prefix: 'avatars/' }))?.objects.length).toBe(0);
    expect((await getAvatar(alice.token)).status).toBe(404);
  });

  it('is removed together with the account', async () => {
    const alice = await registerReader();
    await putAvatar(alice.token, PNG, 'image/png');
    expect((await env.MEDIA?.list({ prefix: 'avatars/' }))?.objects.length).toBe(1);
    expect((await call('/me', { method: 'DELETE', token: alice.token })).status).toBe(200);
    expect((await env.MEDIA?.list({ prefix: 'avatars/' }))?.objects.length).toBe(0);
    expect(
      await env.DB.prepare('select count(*) as n from user_avatars').first<{ n: number }>(),
    ).toEqual({ n: 0 });
  });

  it('rejects oversized, wrong-type, fake and empty uploads', async () => {
    const alice = await registerReader();
    const big = new Uint8Array(2 * 1024 * 1024 + 10_000);
    big.set(PNG);
    expect((await putAvatar(alice.token, big, 'image/png')).status).toBe(413);
    expect(
      (
        await putAvatar(
          alice.token,
          new TextEncoder().encode('<svg onload=alert(1)>'),
          'image/svg+xml',
        )
      ).status,
    ).toBe(415);
    expect(
      (
        await putAvatar(
          alice.token,
          new TextEncoder().encode('<script>alert(1)</script>'),
          'image/png',
        )
      ).status,
    ).toBe(400);
    expect((await putAvatar(alice.token, new Uint8Array(0), 'image/png')).status).toBe(400);
    expect((await putAvatar(alice.token, PNG, 'image/jpeg')).status).toBe(400); // declared type must match the bytes
    expect((await env.MEDIA?.list({ prefix: 'avatars/' }))?.objects.length).toBe(0);
  });

  it('PATCH /me accepts only null for avatarMediaId (removes the avatar)', async () => {
    const alice = await registerReader();
    await putAvatar(alice.token, PNG, 'image/png');
    expect(
      (
        await call('/me', {
          method: 'PATCH',
          token: alice.token,
          json: { avatarMediaId: IDS.mediaCover },
        })
      ).status,
    ).toBe(400);
    const res = await call<{ avatarMediaId: string | null }>('/me', {
      method: 'PATCH',
      token: alice.token,
      json: { avatarMediaId: null },
    });
    expect(res.body.avatarMediaId).toBeNull();
    expect((await getAvatar(alice.token)).status).toBe(404);
  });
});

describe('archive', () => {
  it('hides a pattern like a draft, withdraws its media, and can be published again without re-notifying', async () => {
    const reader = await registerReader(undefined, 'en');
    const media = await adminUpload(editor, PNG);
    const created = await call<{ id: string }>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern(media.id, 'to-archive'),
    });
    await call(`/admin/patterns/${created.body.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(
      (await call<{ total: number }>('/me/notifications', { token: reader.token })).body.total,
    ).toBe(1);

    const archived = await call<{ status: string }>(`/admin/patterns/${created.body.id}/archive`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(archived.body.status).toBe('archived');
    expect((await call(`/patterns/${created.body.id}`)).status).toBe(404);
    expect((await rawCall(`/api/v1/media/${media.id}`)).status).toBe(404);
    expect(
      (
        await call<{ items: { id: string }[] }>('/admin/patterns?status=archived', {
          cookie: analyst,
        })
      ).body.items.map((p) => p.id),
    ).toContain(created.body.id);
    expect(
      (await call<{ items: { slug: string }[] }>('/patterns')).body.items.map((p) => p.slug),
    ).not.toContain('to-archive');

    const again = await call<{ status: string }>(`/admin/patterns/${created.body.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(again.body.status).toBe('published');
    expect((await call(`/patterns/${created.body.id}`)).status).toBe(200);
    expect(
      (await call<{ total: number }>('/me/notifications', { token: reader.token })).body.total,
    ).toBe(1); // not notified twice
  });

  it('keeps readers’ notes (delete is refused) and is an editorial action', async () => {
    const reader = await registerReader();
    const anchor = {
      blockId: 'b_intro___',
      start: 0,
      end: 6,
      quote: 'Cotton',
      prefix: '',
      suffix: ' yarn',
      articleRevision: 1,
    };
    await call('/me/notes/0197a1f0-0000-7000-8000-0000000000aa', {
      method: 'PUT',
      token: reader.token,
      json: { patternId: IDS.published, anchor, body: 'keep', color: 'blue' },
    });
    expect(
      (
        await call(`/admin/patterns/${IDS.published}/archive`, {
          method: 'POST',
          cookie: analyst,
          admin: true,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(`/admin/patterns/${IDS.published}/archive`, {
          method: 'POST',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(`/admin/patterns/${IDS.published}`, {
          method: 'DELETE',
          cookie: owner,
          admin: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (await call<{ items: unknown[] }>('/me/notes', { token: reader.token })).body.items,
    ).toHaveLength(1);
  });
});

describe('administrator settings and featured patterns', () => {
  it('has safe defaults, is owner-writable only, and feeds /config', async () => {
    const def = await call<{
      featuredPatternIds: string[];
      minSupportedAppVersion: string;
      voiceReaderEnabled: boolean;
      updatedAt: string | null;
    }>('/admin/settings', { cookie: analyst });
    expect(def.body).toEqual({
      featuredPatternIds: [],
      minSupportedAppVersion: '1.0.0',
      voiceReaderEnabled: true,
      updatedAt: null,
    });
    expect(
      (
        await call('/admin/settings', {
          method: 'PATCH',
          cookie: editor,
          admin: true,
          json: { voiceReaderEnabled: false },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('/admin/settings', {
          method: 'PATCH',
          cookie: owner,
          admin: true,
          json: { minSupportedAppVersion: 'v1' },
        })
      ).status,
    ).toBe(400);
    const set = await call<{ minSupportedAppVersion: string; updatedAt: string }>(
      '/admin/settings',
      {
        method: 'PATCH',
        cookie: owner,
        admin: true,
        json: { minSupportedAppVersion: '1.2.0', voiceReaderEnabled: false },
      },
    );
    expect(set.body.minSupportedAppVersion).toBe('1.2.0');
    expect(set.body.updatedAt).toBeTruthy();
    const config = await call<{
      minSupportedAppVersion: string;
      features: { voiceReader: boolean };
    }>('/config');
    expect(config.body.minSupportedAppVersion).toBe('1.2.0');
    expect(config.body.features.voiceReader).toBe(false);
  });

  it('features published patterns in the editor’s order and rejects drafts, scheduled and duplicates', async () => {
    const put = (ids: string[], cookie = editor) =>
      call<{ featuredPatternIds: string[] }>('/admin/featured-patterns', {
        method: 'PUT',
        cookie,
        admin: true,
        json: { patternIds: ids },
      });
    expect((await put([IDS.publishedAr, IDS.published])).body.featuredPatternIds).toEqual([
      IDS.publishedAr,
      IDS.published,
    ]);
    const home = await call<{ featured: { id: string }[] }>('/home');
    expect(home.body.featured.map((p) => p.id)).toEqual([IDS.publishedAr, IDS.published]);
    expect((await put([IDS.draft])).status).toBe(400);
    expect((await put([IDS.scheduled])).status).toBe(400);
    expect((await put([IDS.published, IDS.published])).status).toBe(400);
    expect((await put([IDS.published], analyst)).status).toBe(403);
    // a featured pattern that is later unpublished simply stops being shown
    await call(`/admin/patterns/${IDS.publishedAr}/unpublish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(
      (await call<{ featured: { id: string }[] }>('/home')).body.featured.map((p) => p.id),
    ).toEqual([IDS.published]);
    // clearing falls back to the most popular
    await put([]);
    expect((await call<{ featured: unknown[] }>('/home')).body.featured.length).toBeGreaterThan(0);
  });
});

describe('administrator password change', () => {
  const change = (cookie: string, currentPassword: string, newPassword: string) =>
    call<{ error?: { code: string; details?: { path: string }[] } }>(
      '/admin/auth/change-password',
      { method: 'POST', cookie, admin: true, json: { currentPassword, newPassword } },
    );
  const login = (email: string, password: string) =>
    call('/admin/auth/login', { method: 'POST', admin: true, json: { email, password } });

  it('requires the current password, enforces the policy, and replaces the credential', async () => {
    const wrong = await change(editor, 'not-the-password-1', 'a-brand-new-pass-1');
    expect(wrong.status).toBe(400);
    expect(wrong.body.error?.details?.[0]?.path).toBe('currentPassword');
    expect((await change(editor, SYNTHETIC_ADMIN_PASSWORD, 'short')).status).toBe(400);
    expect((await change(editor, SYNTHETIC_ADMIN_PASSWORD, SYNTHETIC_ADMIN_PASSWORD)).status).toBe(
      400,
    );

    expect((await change(editor, SYNTHETIC_ADMIN_PASSWORD, 'a-brand-new-pass-1')).status).toBe(200);
    expect((await login('editor@example.test', SYNTHETIC_ADMIN_PASSWORD)).status).toBe(401);
    expect((await login('editor@example.test', 'a-brand-new-pass-1')).status).toBe(200);
  });

  it('keeps the current session and ends every other session of that administrator', async () => {
    const other = await loginAdmin('editor@example.test');
    expect((await call('/admin/auth/me', { cookie: other })).status).toBe(200);
    expect((await change(editor, SYNTHETIC_ADMIN_PASSWORD, 'a-brand-new-pass-1')).status).toBe(200);
    expect((await call('/admin/auth/me', { cookie: editor })).status).toBe(200);
    expect((await call('/admin/auth/me', { cookie: other })).status).toBe(401);
    expect((await call('/admin/auth/me', { cookie: owner })).status).toBe(200); // other administrators are untouched
  });

  it('stores the new hash peppered, is audited, and needs the CSRF header', async () => {
    expect(
      (
        await call('/admin/auth/change-password', {
          method: 'POST',
          cookie: editor,
          json: { currentPassword: SYNTHETIC_ADMIN_PASSWORD, newPassword: 'a-brand-new-pass-1' },
        })
      ).status,
    ).toBe(403);
    await change(editor, SYNTHETIC_ADMIN_PASSWORD, 'a-brand-new-pass-1');
    const row = await env.DB.prepare(
      "select password_hash from admin_users where email = 'editor@example.test'",
    ).first<{ password_hash: string }>();
    expect(row?.password_hash).toMatch(/^pbkdf2-sha256-p1\$/);
    expect(row?.password_hash).not.toContain('a-brand-new-pass-1');
    const log = await env.DB.prepare(
      "select action, detail_json from audit_logs where action = 'admin.change_password'",
    ).first<{ detail_json: string }>();
    expect(log).not.toBeNull();
    expect(log?.detail_json).not.toMatch(/pass/i);
  });

  it('cannot be used to brute-force the current password (per-administrator limit)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1)
      statuses.push((await change(editor, `wrong-password-${i}`, 'a-brand-new-pass-1')).status);
    expect(statuses.slice(0, 5)).toEqual([400, 400, 400, 400, 400]);
    expect(statuses.slice(5)).toEqual([429, 429]);
  });

  it('upgrades a legacy (un-peppered) hash to the peppered format on successful login', async () => {
    // beforeEach already signed everyone in (which upgrades them), so put a LEGACY hash back first.
    const legacy = await createPasswordHasher(10_000).hash(SYNTHETIC_ADMIN_PASSWORD);
    await env.DB.prepare(
      "update admin_users set password_hash = ? where email = 'analyst@example.test'",
    )
      .bind(legacy)
      .run();
    const before = await env.DB.prepare(
      "select password_hash from admin_users where email = 'analyst@example.test'",
    ).first<{ password_hash: string }>();
    expect(before?.password_hash).toMatch(/^pbkdf2-sha256\$/);
    expect((await login('analyst@example.test', SYNTHETIC_ADMIN_PASSWORD)).status).toBe(200);
    const after = await env.DB.prepare(
      "select password_hash from admin_users where email = 'analyst@example.test'",
    ).first<{ password_hash: string }>();
    expect(after?.password_hash).toMatch(/^pbkdf2-sha256-p1\$/);
    expect((await login('analyst@example.test', SYNTHETIC_ADMIN_PASSWORD)).status).toBe(200);
  });
});

describe('email verification', () => {
  it('re-sends only while unverified, is rate limited, and stops once verified', async () => {
    const reader = await registerReader();
    await env.DB.prepare('delete from email_outbox').run();
    expect(
      (await call('/me/email-verification', { method: 'POST', token: reader.token })).status,
    ).toBe(200);
    expect(
      (await env.DB.prepare('select count(*) as n from email_outbox').first<{ n: number }>())?.n,
    ).toBe(1);
    await call('/me/email-verification', { method: 'POST', token: reader.token });
    await call('/me/email-verification', { method: 'POST', token: reader.token });
    expect(
      (await call('/me/email-verification', { method: 'POST', token: reader.token })).status,
    ).toBe(429);

    const mail = await env.DB.prepare('select body from email_outbox limit 1').first<{
      body: string;
    }>();
    const token = decodeURIComponent(
      new URL(/(https?:\/\/\S+)/.exec(mail?.body ?? '')?.[1] ?? '').searchParams.get('token') ?? '',
    );
    expect((await call('/auth/verify-email', { method: 'POST', json: { token } })).status).toBe(
      200,
    );
    // Replaying the link is harmless and idempotent: it must NOT move the recorded verification time.
    const first = await env.DB.prepare('select email_verified_at from users where id = ?')
      .bind(reader.userId)
      .first<{ email_verified_at: number }>();
    await new Promise((r) => setTimeout(r, 20));
    expect((await call('/auth/verify-email', { method: 'POST', json: { token } })).status).toBe(
      200,
    );
    const second = await env.DB.prepare('select email_verified_at from users where id = ?')
      .bind(reader.userId)
      .first<{ email_verified_at: number }>();
    expect(second?.email_verified_at).toBe(first?.email_verified_at);
  });

  it('is a no-op once the address is verified (no mail is queued)', async () => {
    const reader = await registerReader();
    const mail = await env.DB.prepare('select body from email_outbox where to_address = ?')
      .bind(reader.email)
      .first<{ body: string }>();
    const token = decodeURIComponent(
      new URL(/(https?:\/\/\S+)/.exec(mail?.body ?? '')?.[1] ?? '').searchParams.get('token') ?? '',
    );
    expect((await call('/auth/verify-email', { method: 'POST', json: { token } })).status).toBe(
      200,
    );
    await env.DB.prepare('delete from email_outbox').run();
    expect(
      (await call('/me/email-verification', { method: 'POST', token: reader.token })).status,
    ).toBe(200);
    expect(
      (await env.DB.prepare('select count(*) as n from email_outbox').first<{ n: number }>())?.n,
    ).toBe(0);
  });

  it('requires authentication to re-send', async () => {
    expect((await call('/me/email-verification', { method: 'POST' })).status).toBe(401);
  });
});
