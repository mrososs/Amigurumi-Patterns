import { and, eq, sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import { categories, mediaAssets } from '@amigurumi/database';
import type { ApiError } from '@amigurumi/contracts';
import type { AppEnv } from '../env.ts';
import { authenticateAdmin } from '../security/admin-session.ts';
import { constantTimeEqual } from '../security/crypto.ts';
import { createAuth, BA_BASE_PATH } from '../services/auth.ts';
import { MAX_IMAGE_BYTES, imageSize, sniffMime } from '../services/media.ts';
import { ApiException, notFound, unavailable, validationFailed } from '../utils/errors.ts';
import { uploadSignature } from './admin-media.ts';

/**
 * Routes that are not part of the JSON contract table: operational probes, the email-verification link target,
 * the signed upload target and media delivery. They are listed in docs/integration/BACKEND-HANDOFF.md.
 */
export function mountExtras(app: Hono<AppEnv>): void {
  // ── Probes. Reveal nothing about configuration, versions or data. ───────
  app.get('/health', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ status: 'ok' });
  });

  app.get('/ready', async (c) => {
    c.header('Cache-Control', 'no-store');
    try {
      await c.var.db.run(sql`select 1`);
      return c.json({ status: 'ready', checks: { database: 'ok' } });
    } catch {
      const body: ApiError = {
        error: {
          code: 'unavailable',
          message: 'Dependency check failed',
          requestId: c.var.requestId,
        },
      };
      return c.json(body, 503);
    }
  });

  // ── Email verification link target (Better Auth). Only this one GET is exposed. ──
  app.get(`${BA_BASE_PATH}/verify-email`, (c) => createAuth(c).handler(c.req.raw));
  app.all(`${BA_BASE_PATH}/*`, () => {
    throw notFound('Route');
  });

  // ── Media upload target (PUT, signed URL, no cookie) ────────────────────
  app.put('/api/v1/admin/media/uploads/:id/content', async (c) => {
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment yet');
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
    if (c.req.header('content-type')?.split(';')[0]?.trim() !== row.mimeType) {
      throw new ApiException(
        'unsupported_media_type',
        'Content-Type does not match the declared type',
      );
    }
    const body = new Uint8Array(await c.req.arrayBuffer());
    if (body.byteLength > MAX_IMAGE_BYTES || body.byteLength !== row.bytes) {
      throw new ApiException('payload_too_large', 'Uploaded size does not match the declared size');
    }
    const mime = sniffMime(body);
    if (mime !== row.mimeType || !imageSize(body, mime)) {
      throw validationFailed('File content is not a valid image of the declared type');
    }
    await bucket.put(row.r2Key, body, { httpMetadata: { contentType: row.mimeType } });
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true });
  });

  // ── Media delivery ───────────────────────────────────────────────────────
  // Public only while the asset is used by a PUBLISHED pattern or a category cover. Everything else (drafts, orphans,
  // pending uploads) is visible to signed-in administrators only, and answers 404 to everyone else.
  app.get('/api/v1/media/:id', async (c) => {
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment yet');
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
        throw notFound('Media');
      }
    }
    const object = await bucket.get(row.r2Key);
    if (!object) throw notFound('Media');
    return new Response(object.body, {
      headers: {
        'Content-Type': row.mimeType,
        'Content-Length': String(object.size),
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': isPublic ? 'public, max-age=300' : 'private, no-store',
        ETag: `"${row.id}"`,
      },
    });
  });
}
