import { ERROR_STATUS, type ErrorCode } from '@amigurumi/contracts';

export interface ErrorDetail {
  path: string;
  message: string;
}

/** Thrown anywhere in a handler; the global error handler turns it into the contract's `ApiError` body. */
export class ApiException extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetail[] | undefined;
  readonly headers: Record<string, string> | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options: { details?: ErrorDetail[]; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = 'ApiException';
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

export const unauthenticated = (message = 'Authentication required') =>
  new ApiException('unauthenticated', message);
export const forbidden = (message = 'You are not allowed to do this') =>
  new ApiException('forbidden', message);
/** Also used for "exists but is not yours": never reveal which. */
export const notFound = (what = 'Resource') => new ApiException('not_found', `${what} not found`);
export const conflict = (message: string) => new ApiException('conflict', message);
export const validationFailed = (message: string, details?: ErrorDetail[]) =>
  new ApiException('validation_failed', message, details ? { details } : {});
export const unavailable = (message: string) => new ApiException('unavailable', message);
