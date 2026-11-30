import { placeholderPng } from '../png.ts';
import { fail, type RawHandlers, type RawReply } from '../types.ts';
import { isValidUploadSignature } from '../upload.ts';
import { isMediaPublic, userView } from './views.ts';

const ALLOWED_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;

/** An `ApiError` reply for a raw operation. */
function failure(...args: Parameters<typeof fail>): RawReply {
  const reply = fail(...args);
  return { status: reply.status, body: reply.body, contentType: 'application/json' };
}

/** Type and size gate shared by both uploads: 415 for a type other than JPEG/PNG/WebP, 413 over the limit. */
function checkImage(upload: Blob | undefined, maxBytes: number): RawReply | null {
  if (!upload) return failure('validation_failed', 'An image body is required');
  if (!ALLOWED_TYPES.includes(upload.type)) {
    return failure('unsupported_media_type', 'Only JPEG, PNG and WebP images are accepted');
  }
  if (upload.size > maxBytes) {
    return failure('payload_too_large', `Images may be at most ${maxBytes / (1024 * 1024)} MB`);
  }
  if (upload.size === 0) return failure('content_unsafe', 'The image is empty');
  return null;
}

/**
 * Handlers for the four operations whose bodies are image bytes. They are written by hand because the contract
 * has no JSON schema for them; the table type still forces one handler per raw operation.
 */
export const rawHandlers: RawHandlers = {
  uploadMyAvatar: ({ db, session, input }) => {
    if (session?.kind !== 'user') return failure('unauthenticated', 'Sign in required');
    const user = db.users.get(session.userId);
    if (!user) return failure('not_found', 'User not found');
    const problem = checkImage(input.upload, AVATAR_MAX_BYTES);
    if (problem) return problem;
    const blob = input.upload;
    if (!blob) return failure('validation_failed', 'An image body is required');
    db.avatars.set(user.id, { blob, contentType: blob.type });
    // The avatar is private to the reader and is not a library asset; its id only says "an avatar exists".
    user.avatarMediaId = db.nextId();
    return { status: 200, body: userView(user), contentType: 'application/json' };
  },

  // Only ever the caller's own bytes: the owner comes from the token, never from a parameter.
  getMyAvatar: ({ db, session }) => {
    if (session?.kind !== 'user') return failure('unauthenticated', 'Sign in required');
    const avatar = db.avatars.get(session.userId);
    if (!avatar) return failure('not_found', 'No avatar');
    return { status: 200, body: avatar.blob, contentType: avatar.contentType };
  },

  getMedia: ({ db, session, input }) => {
    const id = input.params.id;
    const asset = db.media.get(id);
    if (!asset) return failure('not_found', 'Media not found');
    // Anyone may read an asset a published pattern or a category cover uses; only administrators the rest.
    if (session?.kind !== 'admin' && !isMediaPublic(db, id)) {
      return failure('not_found', 'Media not found');
    }
    const stored = db.mediaContent.get(id);
    const blob = stored?.blob ?? placeholderPng(id);
    return { status: 200, body: blob, contentType: stored?.contentType ?? blob.type };
  },

  // Authorised by the signed query, not by a cookie.
  adminUploadMediaContent: ({ db, input, now }) => {
    const { id } = input.params;
    const { expires, signature } = input.query;
    if (expires * 1000 < now.getTime() || !isValidUploadSignature(db, id, expires, signature)) {
      return failure('forbidden', 'The upload target is invalid or has expired');
    }
    const pending = db.uploads.get(id);
    if (!pending) return failure('not_found', 'Upload not found');
    const problem = checkImage(input.upload, MEDIA_MAX_BYTES);
    if (problem) return problem;
    const blob = input.upload;
    if (!blob) return failure('validation_failed', 'An image body is required');
    if (blob.type !== pending.mimeType) {
      return failure('unsupported_media_type', `Expected ${pending.mimeType}, got ${blob.type}`);
    }
    db.mediaContent.set(id, { blob, contentType: blob.type });
    pending.received = true;
    return { status: 200, body: { ok: true }, contentType: 'application/json' };
  },
};
