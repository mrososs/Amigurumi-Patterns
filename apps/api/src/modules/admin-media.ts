import { and, desc, eq, like, sql } from 'drizzle-orm';
import { categories, mediaAssets, patternMedia } from '@amigurumi/database';
import type { Db } from '../db/client.ts';
import { hmacHex } from '../security/crypto.ts';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import {
  EXTENSION,
  MAX_IMAGE_BYTES,
  imageSize,
  safeFileName,
  sniffMime,
  toMediaAsset,
} from '../services/media.ts';
import { mediaBaseUrl } from '../services/patterns.ts';
import { ApiException, conflict, notFound, unavailable } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

export const UPLOAD_TTL_MS = 10 * 60 * 1000;

/** Signed, expiring capability for the one-time upload URL: no cookie is needed and the URL is useless after 10 minutes. */
export async function uploadSignature(
  pepper: string,
  mediaId: string,
  expires: number,
): Promise<string> {
  return hmacHex(pepper, `upload:${mediaId}:${expires}`);
}

async function usageCounts(db: Db, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: patternMedia.mediaId, n: sql<number>`count(*)` })
    .from(patternMedia)
    .where(sql`${patternMedia.mediaId} in ${ids}`)
    .groupBy(patternMedia.mediaId);
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

export const adminMediaHandlers: HandlerMap = {
  async adminListMedia({ c, db, query }) {
    const where = and(
      eq(mediaAssets.state, 'ready'),
      query.license ? eq(mediaAssets.licenseStatus, query.license) : undefined,
      query.search ? like(mediaAssets.fileName, `%${query.search}%`) : undefined,
      query.unused
        ? sql`not exists (select 1 from pattern_media pm where pm.media_id = ${mediaAssets.id})
            and not exists (select 1 from categories c where c.cover_media_id = ${mediaAssets.id})`
        : undefined,
    );
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(mediaAssets)
      .where(where);
    const rows = await db
      .select()
      .from(mediaAssets)
      .where(where)
      .orderBy(desc(mediaAssets.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const usage = await usageCounts(
      db,
      rows.map((r) => r.id),
    );
    const total = Number(count?.n ?? 0);
    return {
      items: rows.map((r) => toMediaAsset(r, mediaBaseUrl(c), usage.get(r.id) ?? 0)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async adminCreateMediaUpload({ c, db, config, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    if (!c.env.MEDIA) throw unavailable('Media storage is not enabled in this environment yet');
    const id = uuidv7();
    const key = `media/${new Date().getUTCFullYear()}/${id}.${EXTENSION[body.mimeType]}`;
    await db.insert(mediaAssets).values({
      id,
      r2Key: key,
      fileName: safeFileName(body.fileName),
      mimeType: body.mimeType,
      bytes: body.bytes,
      uploadedByAdminId: adminId,
      createdAt: nowIso(),
    });
    const expires = Date.now() + UPLOAD_TTL_MS;
    const signature = await uploadSignature(config.adminSessionPepper, id, expires);
    const origin = new URL(c.req.url).origin;
    return {
      mediaId: id,
      uploadUrl: `${origin}/api/v1/admin/media/uploads/${id}/content?expires=${expires}&signature=${signature}`,
      method: 'PUT' as const,
      headers: { 'Content-Type': body.mimeType },
      expiresAt: new Date(expires).toISOString(),
    };
  },

  async adminCompleteMediaUpload({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const bucket = c.env.MEDIA;
    if (!bucket) throw unavailable('Media storage is not enabled in this environment yet');
    const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, params.id)).limit(1);
    if (!row || row.uploadedByAdminId !== adminId) throw notFound('Media');
    if (row.state === 'ready') throw conflict('This upload is already complete');

    const head = await bucket.head(row.r2Key);
    const reject = async (message: string): Promise<never> => {
      await bucket.delete(row.r2Key);
      await db.delete(mediaAssets).where(eq(mediaAssets.id, row.id));
      throw new ApiException('content_unsafe', message);
    };
    if (!head)
      throw new ApiException('validation_failed', 'No file was uploaded for this media id');
    if (head.size !== row.bytes || head.size > MAX_IMAGE_BYTES)
      return reject('Uploaded size does not match the declared size');

    const object = await bucket.get(row.r2Key, { range: { offset: 0, length: 262_144 } });
    const bytes = object ? new Uint8Array(await object.arrayBuffer()) : new Uint8Array();
    const mime = sniffMime(bytes);
    if (mime !== row.mimeType) return reject('File content does not match the declared image type');
    const size = imageSize(bytes, mime);
    if (!size) return reject('Image dimensions could not be read or are too large');

    const [updated] = await db
      .update(mediaAssets)
      .set({
        width: size.width,
        height: size.height,
        altAr: body.altText.ar ?? null,
        altEn: body.altText.en ?? null,
        licenseStatus: body.licenseStatus,
        licenseSource: body.licenseSource,
        licenseNotes: body.licenseNotes ?? null,
        state: 'ready',
      })
      .where(eq(mediaAssets.id, row.id))
      .returning();
    if (!updated) throw notFound('Media');
    await audit(c, adminId, 'media.upload', 'media', row.id, {
      bytes: row.bytes,
      license: body.licenseStatus,
    });
    return toMediaAsset(updated, mediaBaseUrl(c), 0);
  },

  /** Any administrator may look up a finished asset by id; unfinished uploads are not visible (same rule as the list). */
  async adminGetMedia({ c, db, params }) {
    const [row] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, params.id), eq(mediaAssets.state, 'ready')))
      .limit(1);
    if (!row) throw notFound('Media');
    const usage = await usageCounts(db, [row.id]);
    return toMediaAsset(row, mediaBaseUrl(c), usage.get(row.id) ?? 0);
  },

  async adminUpdateMedia({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const [row] = await db
      .update(mediaAssets)
      .set({
        ...(body.altText ? { altAr: body.altText.ar ?? null, altEn: body.altText.en ?? null } : {}),
        ...(body.licenseStatus ? { licenseStatus: body.licenseStatus } : {}),
        ...(body.licenseSource !== undefined ? { licenseSource: body.licenseSource } : {}),
        ...(body.licenseNotes !== undefined ? { licenseNotes: body.licenseNotes } : {}),
      })
      .where(and(eq(mediaAssets.id, params.id), eq(mediaAssets.state, 'ready')))
      .returning();
    if (!row) throw notFound('Media');
    await audit(
      c,
      adminId,
      'media.update',
      'media',
      row.id,
      body.licenseStatus ? { license: body.licenseStatus } : {},
    );
    const usage = await usageCounts(db, [row.id]);
    return toMediaAsset(row, mediaBaseUrl(c), usage.get(row.id) ?? 0);
  },

  async adminDeleteMedia({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, params.id)).limit(1);
    if (!row) throw notFound('Media');
    const usage = await usageCounts(db, [row.id]);
    const [asCover] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.coverMediaId, row.id))
      .limit(1);
    if ((usage.get(row.id) ?? 0) > 0 || asCover) throw conflict('This media is still in use');
    await db.delete(mediaAssets).where(eq(mediaAssets.id, row.id));
    await c.env.MEDIA?.delete(row.r2Key);
    await audit(c, adminId, 'media.delete', 'media', row.id);
    return { ok: true as const };
  },
};
