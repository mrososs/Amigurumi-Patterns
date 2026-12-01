import type { MediaAsset } from '@amigurumi/contracts';
import { WIDTHS, absoluteUrl } from '../fixtures/photos.ts';
import { buildUploadUrl } from '../upload.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withAdmin } from './util.ts';
import { mediaUsage, mediaView, normalizeSearch } from './views.ts';

/** Fallback display image when the runtime cannot make an object URL for uploaded bytes. */
const UPLOAD_PLACEHOLDER = '/photos/step-1.jpg';

/** A URL the browser can display for bytes the mock holds: an object URL, or the placeholder photograph. */
function displayUrl(blob: Blob | undefined): string {
  try {
    if (blob && typeof URL.createObjectURL === 'function') return URL.createObjectURL(blob);
  } catch {
    // Fall through to the placeholder.
  }
  return absoluteUrl(UPLOAD_PLACEHOLDER);
}

export const adminMediaHandlers: HandlerGroup<
  | 'adminGetMedia'
  | 'adminListMedia'
  | 'adminCreateMediaUpload'
  | 'adminCompleteMediaUpload'
  | 'adminUpdateMedia'
  | 'adminDeleteMedia'
> = {
  // One finished asset (unfinished uploads live in `db.uploads`, not `db.media`, so they answer 404).
  adminGetMedia: withAdmin(({ db, input }) => {
    const asset = db.media.get(input.params.id);
    return asset ? ok(mediaView(db, asset)) : notFound('Media');
  }),

  adminListMedia: withAdmin(({ db, input }) => {
    const q = input.query;
    const needle = q.search ? normalizeSearch(q.search) : null;
    const items = [...db.media.values()]
      .filter(
        (m) =>
          (!q.license || m.license.status === q.license) &&
          (q.unused === undefined || mediaUsage(db, m.id) === 0) &&
          (!needle ||
            normalizeSearch(`${m.fileName} ${m.altText.ar ?? ''} ${m.altText.en ?? ''}`).includes(
              needle,
            )),
      )
      .sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || a.fileName.localeCompare(b.fileName),
      );
    const page = paginate(items, q.page, q.pageSize);
    return ok({ ...page, items: page.items.map((m) => mediaView(db, m)) });
  }),

  // Step 1 of 3. The PUT in step 2 goes nowhere in mock mode; the dashboard may skip it.
  adminCreateMediaUpload: withAdmin(({ db, input, now }) => {
    const mediaId = db.nextId();
    db.uploads.set(mediaId, {
      fileName: input.body.fileName,
      mimeType: input.body.mimeType,
      bytes: input.body.bytes,
      createdAt: now.toISOString(),
      received: false,
    });
    const expiresAtMs = now.getTime() + 15 * 60 * 1000;
    return ok(
      {
        mediaId,
        uploadUrl: buildUploadUrl(db, mediaId, expiresAtMs),
        method: 'PUT' as const,
        headers: { 'content-type': input.body.mimeType },
        expiresAt: new Date(Math.floor(expiresAtMs / 1000) * 1000).toISOString(),
      },
      201,
    );
  }),

  adminCompleteMediaUpload: withAdmin(({ db, input, now }, admin) => {
    const pending = db.uploads.get(input.params.id);
    if (!pending) {
      return db.media.has(input.params.id)
        ? fail('conflict', 'Upload already completed')
        : notFound('Upload');
    }
    // Step 3 verifies what step 2 stored: no bytes, no asset.
    const stored = db.mediaContent.get(input.params.id);
    if (!pending.received || !stored) {
      return fail('content_unsafe', 'The image bytes were not uploaded to the upload target', [
        { path: 'id', message: 'Upload the file to the target first' },
      ]);
    }
    const body = input.body;
    const url = displayUrl(stored.blob);
    const asset: MediaAsset = {
      id: input.params.id,
      fileName: pending.fileName,
      mimeType: pending.mimeType,
      bytes: stored.blob.size,
      width: 731,
      height: 730,
      variants: WIDTHS.map((width) => ({ width, url })),
      altText: body.altText,
      license: {
        status: body.licenseStatus,
        source: body.licenseSource,
        notes: body.licenseNotes ?? null,
      },
      usageCount: 0,
      uploadedByAdminId: admin.adminId,
      createdAt: now.toISOString(),
    };
    db.uploads.delete(input.params.id);
    db.media.set(asset.id, asset);
    return ok(mediaView(db, asset));
  }),

  adminUpdateMedia: withAdmin(({ db, input }) => {
    const asset = db.media.get(input.params.id);
    if (!asset) return notFound('Media');
    const body = input.body;
    if (body.altText !== undefined) asset.altText = body.altText;
    if (body.licenseStatus !== undefined) asset.license.status = body.licenseStatus;
    if (body.licenseSource !== undefined) asset.license.source = body.licenseSource;
    if (body.licenseNotes !== undefined) asset.license.notes = body.licenseNotes;
    return ok(mediaView(db, asset));
  }),

  adminDeleteMedia: withAdmin(({ db, input }) => {
    const asset = db.media.get(input.params.id);
    if (!asset) return notFound('Media');
    const usage = mediaUsage(db, asset.id);
    if (usage > 0) {
      return fail('conflict', `Media is used by ${usage} item(s)`, [
        { path: 'id', message: 'Remove it from patterns and categories first' },
      ]);
    }
    db.media.delete(asset.id);
    return ok({ ok: true });
  }),
};
