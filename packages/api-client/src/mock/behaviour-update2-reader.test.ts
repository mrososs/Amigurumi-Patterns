import { describe, expect, it } from 'vitest';
import { MockFaults } from './faults.ts';
import { mediaIdOf } from './fixtures/photos.ts';
import { expireAccessTokens } from './handlers/tokens.ts';
import { MockMailbox } from './mailbox.ts';
import {
  createKit,
  errorCode,
  expectApiError,
  idOf,
  imageBlob,
  raw,
  registerReader,
  signInAdmin,
  signInDemo,
  uploadToTarget,
  type Kit,
} from './testkit.ts';
import { mockPutUpload } from './upload.ts';

const NEW_EMAIL = 'new.reader@example.test';
const MB = 1024 * 1024;

async function pngMagic(blob: Blob): Promise<number[]> {
  return [...new Uint8Array(await blob.arrayBuffer()).slice(0, 4)];
}

describe('email verification', () => {
  it('registers unverified, then verifies with the emailed token (single use)', async () => {
    const kit = createKit();
    await registerReader(kit, NEW_EMAIL);
    expect((await kit.client.call('getMe')).emailVerifiedAt).toBeNull();
    const mail = MockMailbox.latest('verify-email', NEW_EMAIL);
    expect(mail?.token.length).toBeGreaterThanOrEqual(20);

    await kit.client.call('verifyEmail', { body: { token: mail?.token ?? '' } });
    expect((await kit.client.call('getMe')).emailVerifiedAt).not.toBeNull();

    const again = await raw(kit, 'verifyEmail', { body: { token: mail?.token } });
    expect(again.status).toBe(400);
    expect(errorCode(again)).toBe('validation_failed');
    expect(JSON.stringify(again.body)).toContain('"path":"token"');
  });

  it('rejects an unknown or malformed token with 400', async () => {
    const kit = createKit();
    await expectApiError(
      kit.client.call('verifyEmail', { body: { token: 'x'.repeat(40) } }),
      'validation_failed',
      400,
    );
    expect((await raw(kit, 'verifyEmail', { body: { token: 'short' } })).status).toBe(400);
  });

  it('a token expires after a day', async () => {
    let current = new Date('2026-12-01T10:00:00Z');
    const kit = createKit({ now: () => current });
    await registerReader(kit, NEW_EMAIL);
    const token = MockMailbox.latest('verify-email', NEW_EMAIL)?.token ?? '';
    current = new Date('2026-12-02T11:00:00Z');
    expect((await raw(kit, 'verifyEmail', { body: { token } })).status).toBe(400);
  });

  it('resend sends a new token, limits to 3 per minute (429) and is a no-op when verified', async () => {
    let current = new Date('2026-12-01T10:00:00Z');
    const kit = createKit({ now: () => current });
    await registerReader(kit, NEW_EMAIL);
    const first = MockMailbox.latest('verify-email', NEW_EMAIL)?.token;
    await kit.client.call('resendVerification');
    const second = MockMailbox.latest('verify-email', NEW_EMAIL)?.token;
    expect(second).not.toBe(first);
    // The earlier token no longer works.
    expect((await raw(kit, 'verifyEmail', { body: { token: first } })).status).toBe(400);

    await kit.client.call('resendVerification');
    await kit.client.call('resendVerification');
    await expectApiError(kit.client.call('resendVerification'), 'rate_limited', 429);
    current = new Date(current.getTime() + 61_000);
    await kit.client.call('resendVerification');

    const token = MockMailbox.latest('verify-email', NEW_EMAIL)?.token ?? '';
    await kit.client.call('verifyEmail', { body: { token } });
    const sent = MockMailbox.messages().length;
    for (let i = 0; i < 6; i += 1) await kit.client.call('resendVerification');
    expect(MockMailbox.messages().length).toBe(sent);
  });

  it('the demo reader is already verified, so resend does nothing', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const sent = MockMailbox.messages().length;
    await kit.client.call('resendVerification');
    expect(MockMailbox.messages().length).toBe(sent);
  });

  it('forgot-password records a reset token that resetPassword accepts', async () => {
    const kit = createKit();
    await kit.client.call('forgotPassword', { body: { email: 'demo@amigurumi.test' } });
    const token = MockMailbox.latest('reset-password', 'demo@amigurumi.test')?.token ?? '';
    await kit.client.call('resetPassword', { body: { token, password: 'another-new-password' } });
    await kit.client.call('login', {
      body: { email: 'demo@amigurumi.test', password: 'another-new-password' },
    });
  });
});

describe('reader avatar', () => {
  it('uploads, serves the bytes back and sets avatarMediaId on the user', async () => {
    const kit = createKit();
    await signInDemo(kit);
    expect((await kit.client.call('getMe')).avatarMediaId).toBeNull();
    const up = await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(900, 'image/jpeg') });
    expect(up.status).toBe(200);
    expect((up.json as { avatarMediaId: string | null }).avatarMediaId).not.toBeNull();
    expect((await kit.client.call('getMe')).avatarMediaId).not.toBeNull();

    const down = await kit.client.callRaw('getMyAvatar');
    expect(down.blob?.size).toBe(900);
    expect(down.blob?.type).toBe('image/jpeg');
  });

  it('accepts PNG and WebP and replaces the previous avatar', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(10, 'image/png') });
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(20, 'image/webp') });
    const down = await kit.client.callRaw('getMyAvatar');
    expect(down.blob?.size).toBe(20);
    expect(down.blob?.type).toBe('image/webp');
  });

  it('refuses other types with 415 and anything over 2 MB with 413', async () => {
    const kit = createKit();
    await signInDemo(kit);
    for (const type of ['image/gif', 'image/svg+xml', 'text/html', '']) {
      await expectApiError(
        kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(10, type) }),
        'unsupported_media_type',
        415,
      );
    }
    await expectApiError(
      kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(2 * MB + 1, 'image/png') }),
      'payload_too_large',
      413,
    );
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(2 * MB, 'image/png') });
    // Nothing was stored by the refused attempts.
    expect((await kit.client.callRaw('getMyAvatar')).blob?.size).toBe(2 * MB);
  });

  it('rejects an empty body with 422', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await expectApiError(
      kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(0, 'image/png') }),
      'content_unsafe',
      422,
    );
  });

  it("never serves another reader's avatar", async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(111, 'image/png') });
    const demoToken = kit.client.tokens.get()?.accessToken;

    await registerReader(kit, NEW_EMAIL);
    await expectApiError(kit.client.callRaw('getMyAvatar'), 'not_found', 404);
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(222, 'image/png') });
    expect((await kit.client.callRaw('getMyAvatar')).blob?.size).toBe(222);

    // The demo reader still sees their own bytes, and the route has no id to guess.
    const own = await raw(kit, 'getMyAvatar', { accessToken: demoToken });
    expect(own.status).toBe(200);
    expect((own.body as Blob).size).toBe(111);
  });

  it('answers 401 without a token', async () => {
    const kit = createKit();
    expect((await raw(kit, 'getMyAvatar')).status).toBe(401);
    expect((await raw(kit, 'uploadMyAvatar')).status).toBe(401);
  });

  it('deleteMyAvatar and updateMe with null remove the avatar', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(50, 'image/png') });
    const removed = await kit.client.call('deleteMyAvatar');
    expect(removed.avatarMediaId).toBeNull();
    await expectApiError(kit.client.callRaw('getMyAvatar'), 'not_found', 404);
    // Idempotent.
    expect((await kit.client.call('deleteMyAvatar')).avatarMediaId).toBeNull();

    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(50, 'image/png') });
    const viaProfile = await kit.client.call('updateMe', { body: { avatarMediaId: null } });
    expect(viaProfile.avatarMediaId).toBeNull();
    await expectApiError(kit.client.callRaw('getMyAvatar'), 'not_found', 404);
  });

  it('deleting the account removes the avatar bytes', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await kit.client.callRaw('uploadMyAvatar', { upload: imageBlob(50, 'image/png') });
    await kit.client.call('deleteMe');
    expect(kit.db.avatars.size).toBe(0);
  });
});

describe('getMedia', () => {
  const texture = mediaIdOf('texture'); // only the scheduled headband uses it
  const hero = mediaIdOf('watermarkedHero'); // used by nothing

  it('serves real image bytes for published media, to anyone', async () => {
    const kit = createKit();
    const res = await kit.client.callRaw('getMedia', { params: { id: mediaIdOf('elephant') } });
    expect(res.status).toBe(200);
    expect(res.blob?.type).toBe('image/png');
    expect(await pngMagic(res.blob as Blob)).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('serves a category cover publicly', async () => {
    const kit = createKit();
    const cover = kit.db.categories.values().next().value?.coverMediaId ?? '';
    expect((await kit.client.callRaw('getMedia', { params: { id: cover } })).status).toBe(200);
  });

  it('hides media that no published pattern or category uses from the public (404) but not from admins', async () => {
    const kit = createKit();
    for (const id of [texture, hero]) {
      await expectApiError(kit.client.callRaw('getMedia', { params: { id } }), 'not_found', 404);
    }
    await expectApiError(
      kit.client.callRaw('getMedia', { params: { id: '0197a1f0-0000-7000-8000-00000000ffff' } }),
      'not_found',
      404,
    );
    await signInAdmin(kit, 'analyst');
    for (const id of [texture, hero]) {
      expect((await kit.client.callRaw('getMedia', { params: { id } })).status).toBe(200);
    }
    await kit.client.call('adminLogout');
    await expectApiError(
      kit.client.callRaw('getMedia', { params: { id: hero } }),
      'not_found',
      404,
    );
  });

  it('becomes public when a pattern using it is published, and private again when unpublished', async () => {
    const kit = createKit();
    const headband = kit.db.patterns.get(idOf('cable-headband', 'ar'));
    expect(headband?.status).toBe('scheduled');
    await signInAdmin(kit, 'editor');
    await kit.client.call('adminPublishPattern', {
      params: { id: headband?.id ?? '' },
      body: { expectedRevision: 1 },
    });
    await kit.client.call('adminLogout');
    expect((await kit.client.callRaw('getMedia', { params: { id: texture } })).status).toBe(200);

    await signInAdmin(kit, 'editor');
    await kit.client.call('adminUnpublishPattern', { params: { id: headband?.id ?? '' } });
    await kit.client.call('adminLogout');
    await expectApiError(kit.client.callRaw('getMedia', { params: { id: texture } }), 'not_found');
  });

  it('serves the uploaded bytes for an uploaded asset (admin)', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const { target, put } = await uploadToTarget(kit, imageBlob(777, 'image/webp'), 'a.webp');
    expect(put.ok).toBe(true);
    // Library assets exist once step 3 completes.
    await kit.client.call('adminCompleteMediaUpload', {
      params: { id: target.mediaId },
      body: { altText: {}, licenseStatus: 'pending-confirmation', licenseSource: 'Me' },
    });
    const res = await kit.client.callRaw('getMedia', { params: { id: target.mediaId } });
    expect(res.blob?.size).toBe(777);
    expect(res.blob?.type).toBe('image/webp');
  });
});

describe('adminUploadMediaContent and the three-step upload', () => {
  it('hands out a signed same-origin target the mock recognises', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const target = await kit.client.call('adminCreateMediaUpload', {
      body: { fileName: 'p.png', mimeType: 'image/png', bytes: 10 },
    });
    const url = new URL(target.uploadUrl);
    expect(url.pathname).toBe(`/api/v1/admin/media/uploads/${target.mediaId}/content`);
    expect(url.searchParams.get('signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(url.searchParams.get('expires'))).toBe(Date.parse(target.expiresAt) / 1000);
    expect(target.method).toBe('PUT');
    expect(target.headers['content-type']).toBe('image/png');
  });

  it('runs create → PUT → complete and lists the asset with the stored size', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const { target, put } = await uploadToTarget(kit, imageBlob(4096, 'image/png'), 'three.png');
    expect(put).toMatchObject({ status: 200, ok: true });
    const asset = await kit.client.call('adminCompleteMediaUpload', {
      params: { id: target.mediaId },
      body: {
        altText: { en: 'Three steps' },
        licenseStatus: 'pending-confirmation',
        licenseSource: 'Me',
      },
    });
    expect(asset.bytes).toBe(4096);
    expect(asset.mimeType).toBe('image/png');
    const unused = await kit.client.call('adminListMedia', { query: { unused: 'true' } });
    expect(unused.items.map((m) => m.id)).toContain(target.mediaId);
  });

  it('refuses to complete an upload whose bytes never arrived (422)', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const target = await kit.client.call('adminCreateMediaUpload', {
      body: { fileName: 'p.png', mimeType: 'image/png', bytes: 10 },
    });
    await expectApiError(
      kit.client.call('adminCompleteMediaUpload', {
        params: { id: target.mediaId },
        body: { altText: {}, licenseStatus: 'pending-confirmation', licenseSource: 'Me' },
      }),
      'content_unsafe',
      422,
    );
  });

  it('answers 415 for a wrong type and 413 over 10 MB', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const target = await kit.client.call('adminCreateMediaUpload', {
      body: { fileName: 'p.png', mimeType: 'image/png', bytes: 10 },
    });
    const send = (blob: Blob) => mockPutUpload(target.uploadUrl, target.headers, blob);
    // The Content-Type header decides, like a real PUT.
    const sendAs = (type: string) =>
      mockPutUpload(target.uploadUrl, { 'content-type': type }, imageBlob(10, 'image/png'));
    expect((await sendAs('image/gif')).status).toBe(415);
    expect((await sendAs('text/html')).status).toBe(415);
    // Declared as PNG at step 1, so a JPEG body is refused as well.
    expect(
      (await mockPutUpload(target.uploadUrl, { 'content-type': 'image/jpeg' }, imageBlob(10)))
        .status,
    ).toBe(415);
    expect((await send(imageBlob(10 * MB + 1, 'image/png'))).status).toBe(413);
    expect((await send(imageBlob(10 * MB, 'image/png'))).ok).toBe(true);
  });

  it('answers 403 for a tampered signature, an unknown target and an expired target', async () => {
    let current = new Date('2026-12-01T10:00:00Z');
    const kit = createKit({ now: () => current });
    await signInAdmin(kit, 'editor');
    const target = await kit.client.call('adminCreateMediaUpload', {
      body: { fileName: 'p.png', mimeType: 'image/png', bytes: 10 },
    });
    const tampered = target.uploadUrl.replace(
      /signature=[0-9a-f]{64}/u,
      `signature=${'a'.repeat(64)}`,
    );
    const bad = await mockPutUpload(tampered, target.headers, imageBlob(10));
    expect(bad.status).toBe(403);
    expect(bad.error?.error.code).toBe('forbidden');

    const other = createKit();
    await signInAdmin(other, 'editor');
    const foreign = await other.client.call('adminCreateMediaUpload', {
      body: { fileName: 'p.png', mimeType: 'image/png', bytes: 10 },
    });
    // The same id exists in both databases, but each database signs with its own secret.
    expect(kit.db.uploads.has(foreign.mediaId)).toBe(true);
    const swapped = target.uploadUrl.replace(
      /signature=[0-9a-f]{64}/u,
      `signature=${new URL(foreign.uploadUrl).searchParams.get('signature') ?? ''}`,
    );
    expect((await mockPutUpload(swapped, target.headers, imageBlob(10))).status).toBe(403);

    current = new Date(current.getTime() + 16 * 60_000);
    expect((await mockPutUpload(target.uploadUrl, target.headers, imageBlob(10))).status).toBe(403);
  });

  it('rejects malformed signed queries with 400 before touching the bytes', async () => {
    const kit = createKit();
    const res = await raw(kit, 'adminUploadMediaContent', {
      params: { id: '0197a1f0-0000-7000-8000-000000000001' },
      query: { expires: 1, signature: 'nothex' },
    });
    expect(res.status).toBe(400);
  });

  it('works when two backends exist: each target goes to the backend that signed it', async () => {
    const a = createKit();
    const b = createKit();
    await signInAdmin(a, 'editor');
    await signInAdmin(b, 'editor');
    const { target, put } = await uploadToTarget(a, imageBlob(33, 'image/png'));
    expect(put.ok).toBe(true);
    expect(a.db.mediaContent.has(target.mediaId)).toBe(true);
    expect(b.db.mediaContent.has(target.mediaId)).toBe(false);
  });
});

describe('refresh conflict toggle', () => {
  const expired = async (kit: Kit) => {
    await signInDemo(kit);
    expireAccessTokens(kit.db);
  };

  it('a 409 on refresh does not sign the reader out; the next call refreshes normally', async () => {
    const kit = createKit();
    await expired(kit);
    const before = kit.client.tokens.get();
    MockFaults.failNext('refresh', 'conflict');
    await expectApiError(kit.client.call('getMe'), 'unauthenticated', 401);
    expect(kit.client.tokens.get()).toEqual(before);
    expect((await kit.client.call('getMe')).email).toBe('demo@amigurumi.test');
    expect(kit.client.tokens.get()?.accessToken).not.toBe(before?.accessToken);
  });
});
