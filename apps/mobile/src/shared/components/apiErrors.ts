import { isApiClientError } from '@amigurumi/api-client';

/** Message key (`errors.<code>`) for any thrown value. Screens never show server text, only these keys. */
export function errorMessageKey(error: unknown): string {
  return isApiClientError(error) ? error.messageKey : 'errors.unknown';
}

/** True when the failure looks like connectivity rather than a server answer. */
export function isNetworkError(error: unknown): boolean {
  return isApiClientError(error) && error.code === 'network';
}
