import type { MediaAsset } from '@amigurumi/contracts';
import { WIDTHS, absoluteUrl } from '../fixtures/photos.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withAdmin } from './util.ts';
import { mediaUsage, mediaView, normalizeSearch } from './views.ts';

/** Uploaded files are not stored anywhere in the mock, so every upload displays this registered photograph. */
const UPLOAD_PLACEHOLDER = '/photos/step-1.jpg';
const UPLOAD_ORIGIN = 'https://uploads.mock.amigurumi.test';

export const adminMediaHandlers: HandlerGroup<
  | 'adminListMedia'
  | 'adminCreateMediaUpload'
  | 'adminCompleteMediaUpload'
  | 'adminUpdateMedia'
  | 'adminDeleteMedia'
> = {
  adminListMedia: withAdmin(({ db, input }) => {
    const q = input.query;
    const needle = q.search ? normalizeSearch(q.search) : null;
    const items = [...db.media.values()]
      .filter(
        (m) =>
          (!q.license || m.license.status === q.license) &&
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
    });
    return ok(
      {
        mediaId,
        uploadUrl: `${UPLOAD_ORIGIN}/upload/${mediaId}`,
        method: 'PUT' as const,
        headers: { 'content-type': input.body.mimeType },
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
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
    const body = input.body;
    const url = absoluteUrl(UPLOAD_PLACEHOLDER);
    const asset: MediaAsset = {
      id: input.params.id,
      fileName: pending.fileName,
      mimeType: pending.mimeType,
      bytes: pending.bytes,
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
