import { isApiClientError } from '@amigurumi/api-client';

const ISO_DATE_TIME = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/u;

/** True for `409 revision_conflict` (someone changed the note since the editor loaded it). */
export function isRevisionConflict(error: unknown): boolean {
  return isApiClientError(error) && error.code === 'revision_conflict';
}

/**
 * The stored `updatedAt` the server reports in `details[0].message` of a `revision_conflict` answer. The contract says
 * the message carries it; the surrounding words are not specified, so the timestamp is picked out of the text.
 * `null` when the answer carries none (the caller then re-reads the note).
 */
export function currentUpdatedAtOf(error: unknown): string | null {
  if (!isApiClientError(error)) return null;
  const message = error.details[0]?.message ?? '';
  return ISO_DATE_TIME.exec(message)?.[0] ?? null;
}
