import { and, eq, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import { categories, mediaAssets, userAvatars, users } from '@amigurumi/database';
import type { AppEnv } from '../env.ts';
import { authenticateAdmin } from '../security/admin-session.ts';
import { constantTimeEqual } from '../security/crypto.ts';
import { applyRouteLimit } from '../security/rate-limit.ts';
import { authenticateUser } from '../security/user-session.ts';
import { toUser } from '../services/auth.ts';
import { removeAvatar } from '../services/avatar.ts';
import { contentTypeOf, intakeImage, isImageMime } from '../services/image-intake.ts';
import { MAX_IMAGE_BYTES, EXTENSION } from '../services/media.ts';
import { ApiException, notFound, unavailable, validationFailed } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import { uploadSignature } from './admin-media.ts';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/**
 * The four operations of the contract whose bodies are image bytes (`raw` in routes.ts):
 *   getMedia, adminUploadMediaContent, uploadMyAvatar, getMyAvatar.
 * They bypass the JSON router, so each applies its own rate limit, authorisation and validation.
 */
export function mountRaw(app: Hono<AppEnv>): void {
  // ── adminUploadMediaContent: PUT bytes to the one-time signed target ─────
  app.put('/api/v1/admin/media/uploads/:id/content', async (c) => {
    c.header('Cache-Control', 'no-store');
    await applyRouteLimit(c, 'adminUploadMediaContent');
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment');

    const id = c.req.param('id');
    const expires = Number(c.req.query('expires'));
    const signature = c.req.query('signature') ?? '';
    const expected = await uploadSignature(c.var.config.adminSessionPepper, id, expires);
    if (
      !Number.isFinite(expires) ||
      expires < Date.now() ||
      !constantTimeEqual(signature, expected)
    ) {
      throw new ApiException('forbidden', 'Upload link is invalid or has expired');
    }

    const [row] = await c.var.db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
    if (!row || row.state !== 'pending') throw notFound('Upload');
    if (contentTypeOf(c.req.header('content-type')) !== row.mimeType) {
      throw new ApiException(
        'unsupported_media_type',
        'Content-Type does not match the declared type',
      );
    }
    const received = new Uint8Array(await c.req.arrayBuffer());
    if (received.byteLength > MAX_IMAGE_BYTES || received.byteLength !== row.bytes) {
      throw new ApiException('payload_too_large', 'Uploaded size does not match the declared size');
    }

    const image = intakeImage(received, row.mimeType); // type + dimensions verified, metadata (EXIF/GPS/XMP…) removed
    await bucket.put(row.r2Key, image.bytes, { httpMetadata: { contentType: image.mime } });
    // Record the size that is actually stored (it shrinks when metadata is removed): `complete` verifies this number.
    await c.var.db
      .update(mediaAssets)
      .set({ bytes: image.bytes.byteLength, width: image.width, height: image.height })
      .where(eq(mediaAssets.id, row.id));
    return c.json({ ok: true });
  });

  // ── getMedia: public only while published; revalidated on every use ──────
  app.get('/api/v1/media/:id', async (c) => {
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment');
    const id = c.req.param('id');
    const [row] = await c.var.db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, id), eq(mediaAssets.state, 'ready')))
      .limit(1);
    if (!row) throw notFound('Media');

    const [published] = await c.var.db
      .select({ ok: sql<number>`1` })
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.id, id),
          sql`(exists (select 1 from pattern_media pm join patterns p on p.id = pm.pattern_id where pm.media_id = ${id} and p.status = 'published')
            or exists (select 1 from ${categories} where ${categories.coverMediaId} = ${id}))`,
        ),
      )
      .limit(1);

    const isPublic = published !== undefined;
    if (!isPublic) {
      try {
        await authenticateAdmin(c, ['owner', 'editor', 'analyst']);
      } catch {
        throw notFound('Media'); // never reveal that an unpublished asset exists
      }
    }

    // `no-cache` = "store it, but ask me before every reuse". The check above runs on each revalidation, so unpublishing
    // withdraws the image immediately for browsers and shared caches alike; the ETag turns the common case into a cheap 304.
    // Unpublished assets (visible to administrators only) are never stored by any cache.
    const headers: Record<string, string> = {
      'Cache-Control': isPublic ? 'public, no-cache' : 'private, no-store',
      Vary: 'Cookie',
      ETag: `"${row.id}-${row.bytes}"`,
      'X-Content-Type-Options': 'nosniff',
    };
    if (isPublic && c.req.header('if-none-match') === headers.ETag) {
      return new Response(null, { status: 304, headers });
    }
    const object = await bucket.get(row.r2Key);
    if (!object) throw notFound('Media');
    return new Response(object.body, {
      headers: {
        ...headers,
        'Content-Type': row.mimeType,
        'Content-Length': String(object.size),
        'Content-Disposition': 'inline',
      },
    });
  });

  // ── uploadMyAvatar ───────────────────────────────────────────────────────
  app.put('/api/v1/me/avatar', async (c) => {
    c.header('Cache-Control', 'no-store');
    await applyRouteLimit(c, 'uploadMyAvatar');
    const principal = await authenticateUser(c);
    c.set('principal', principal);
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment');

    const declared = contentTypeOf(c.req.header('content-type'));
    if (!isImageMime(declared)) {
      throw new ApiException('unsupported_media_type', 'Avatar must be a JPEG, PNG or WebP image');
    }
    const received = new Uint8Array(await c.req.arrayBuffer());
    if (received.byteLength === 0) throw validationFailed('Empty body');
    if (received.byteLength > MAX_AVATAR_BYTES) {
      throw new ApiException('payload_too_large', 'Avatar must be 2 MB or smaller');
    }
    const image = intakeImage(received, declared);

    const id = uuidv7();
    const key = `avatars/${principal.userId}/${id}.${EXTENSION[image.mime]}`;
    await bucket.put(key, image.bytes, { httpMetadata: { contentType: image.mime } });
    await removeAvatar(c, principal.userId); // replace: delete the previous object and row
    await c.var.db.insert(userAvatars).values({
      id,
      userId: principal.userId,
      r2Key: key,
      mimeType: image.mime,
      bytes: image.bytes.byteLength,
      width: image.width,
      height: image.height,
      createdAt: nowIso(),
    });
    const [updated] = await c.var.db
      .update(users)
      .set({ avatarMediaId: id, updatedAt: new Date() })
      .where(eq(users.id, principal.userId))
      .returning();
    if (!updated) throw notFound('User');
    return c.json(toUser(updated));
  });

  // ── getMyAvatar: only the owner, never cacheable ─────────────────────────
  app.get('/api/v1/me/avatar', async (c) => {
    const principal = await authenticateUser(c);
    c.set('principal', principal);
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment');
    const [row] = await c.var.db
      .select()
      .from(userAvatars)
      .where(eq(userAvatars.userId, principal.userId)) // ownership comes from the token, never from the URL
      .limit(1);
    if (!row) throw notFound('Avatar');
    const object = await bucket.get(row.r2Key);
    if (!object) throw notFound('Avatar');
    return new Response(object.body, {
      headers: {
        'Content-Type': row.mimeType,
        'Content-Length': String(object.size),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  });
}
