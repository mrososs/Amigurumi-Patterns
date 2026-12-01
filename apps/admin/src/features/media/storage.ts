import { ApiClientError, errorFromResponse, type ClientErrorCode } from '@amigurumi/api-client';
import { env } from '../../app/env.ts';

/** What step 1 (`adminCreateMediaUpload`) returned and step 2 needs. */
export interface UploadTarget {
  mediaId: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface UploadContext {
  /** Aborts the request when the person cancels. */
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Sends the bytes to the one-time URL from step 1. Replaced in tests. */
export type FileUploader = (
  target: UploadTarget,
  file: Blob,
  context?: UploadContext,
) => Promise<void>;

const STATUS_CODE: Record<number, ClientErrorCode> = {
  400: 'validation_failed',
  403: 'forbidden',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'content_unsafe',
};

export function errorForStatus(status: number): ApiClientError {
  return new ApiClientError({ code: STATUS_CODE[status] ?? 'unknown', status });
}

/** True when the person (not a timeout) aborted the upload. */
export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function errorFromFetch(response: Response): Promise<ApiClientError> {
  const body = await response.json().then(
    (value: unknown) => value,
    () => null,
  );
  const error = errorFromResponse(response.status, body);
  // A body that is not the API's error shape still has a meaningful status (403, 413, 415 ...).
  return error.code === 'unknown' ? errorForStatus(response.status) : error;
}

/**
 * The real PUT. Authorisation is the signed query in `uploadUrl`, so no cookie is sent (`credentials: 'omit'`) and the
 * only headers are the ones the API returned. Network failures and timeouts are reported as `network`.
 */
export const putToStorage: FileUploader = async (target, file, context = {}) => {
  const doFetch = context.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeout = AbortSignal.timeout(context.timeoutMs ?? 60_000);
  const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await doFetch(target.uploadUrl, {
      method: target.method,
      headers: target.headers,
      body: file,
      credentials: 'omit',
      signal,
    });
  } catch {
    if (context.signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');
    throw new ApiClientError({ code: 'network', status: 0 });
  }
  if (!response.ok) throw await errorFromFetch(response);
};

/**
 * In prototype (mock) mode the bytes go to the mock backend through its mockPutUpload helper (the equivalent of
 * the real PUT), so every later step sees a real round trip, including the same 403/413/415 answers.
 * A mock that cannot be reached fails the upload; it is never reported as sent.
 */
export const putToMockStorage: FileUploader = async (target, file) => {
  const { mockPutUpload } = await import('@amigurumi/api-client/mock');
  let result: Awaited<ReturnType<typeof mockPutUpload>>;
  try {
    result = await mockPutUpload(target.uploadUrl, target.headers, file);
  } catch {
    throw new ApiClientError({ code: 'unavailable', status: 503 });
  }
  if (!result.ok) throw errorForStatus(result.status);
};

/** The uploader for the current API mode. */
export function defaultUploader(): FileUploader {
  return env.apiMode === 'mock' ? putToMockStorage : putToStorage;
}
