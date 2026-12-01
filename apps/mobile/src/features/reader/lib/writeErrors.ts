import { isApiClientError } from '@amigurumi/api-client';

/**
 * Failures worth retrying later: the request may never have reached the server, or the server was briefly unable.
 * `rate_limited` is included (wait and retry). Everything else is a decision of the server and retrying cannot help:
 * 403 suspended, 404 gone, 409 conflict, 400 invalid.
 */
export function isRetryableWrite(error: unknown): boolean {
  if (!isApiClientError(error)) return true; // an unexpected throw is most likely a transport problem
  return (
    error.code === 'network' ||
    error.code === 'unavailable' ||
    error.code === 'internal_error' ||
    error.code === 'rate_limited' ||
    error.code === 'unknown'
  );
}

/** True for answers that mean "this thing is not there (any more)". */
export function isGone(error: unknown): boolean {
  return isApiClientError(error) && error.code === 'not_found';
}

/**
 * Message key for a failed write. Retryable failures say the change will be retried; permanent ones use the shared
 * `errors.<code>` text (conflict, forbidden, not_found, rate limit, validation) because that is what the reader can act on.
 */
export function writeErrorKey(error: unknown): string {
  if (isRetryableWrite(error) && !(isApiClientError(error) && error.code === 'rate_limited')) {
    return 'reader.sync.willRetry';
  }
  return isApiClientError(error) ? error.messageKey : 'errors.unknown';
}

/** Message key for a failed action that is NOT retried in the background (favourite, completion): the shared error text. */
export function errorKey(error: unknown): string {
  return isApiClientError(error) ? error.messageKey : 'errors.unknown';
}
