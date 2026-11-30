import { ApiErrorSchema, type ErrorCode } from '@amigurumi/contracts';

export type ClientErrorCode = ErrorCode | 'network' | 'unknown';

export interface FieldIssue {
  path: string;
  message: string;
}

/**
 * The only error type the UI sees. `code` maps one-to-one onto the `errors.*` message keys
 * in @amigurumi/localization, so screens never display server text.
 */
export class ApiClientError extends Error {
  readonly code: ClientErrorCode;
  readonly status: number;
  readonly requestId: string | null;
  readonly details: readonly FieldIssue[];
  /** How long the server asks the client to wait (429/503), in seconds. */
  readonly retryAfterSeconds: number | null;

  constructor(init: {
    code: ClientErrorCode;
    status: number;
    message?: string;
    requestId?: string | null;
    details?: readonly FieldIssue[];
    retryAfterSeconds?: number | null;
  }) {
    super(init.message ?? init.code);
    this.name = 'ApiClientError';
    this.code = init.code;
    this.status = init.status;
    this.requestId = init.requestId ?? null;
    this.details = init.details ?? [];
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  /** Message key in the shared catalogue, e.g. `errors.not_found`. */
  get messageKey(): string {
    return `errors.${this.code}`;
  }

  /** First server-side message for a field, for inline form errors. */
  issueFor(path: string): string | undefined {
    return this.details.find((d) => d.path === path)?.message;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function errorFromResponse(
  status: number,
  body: unknown,
  retryAfterSeconds?: number,
): ApiClientError {
  const parsed = ApiErrorSchema.safeParse(body);
  if (parsed.success) {
    const { code, message, requestId, details } = parsed.data.error;
    return new ApiClientError({
      code,
      status,
      message,
      requestId,
      details: details ?? [],
      retryAfterSeconds: retryAfterSeconds ?? null,
    });
  }
  return new ApiClientError({
    code: 'unknown',
    status,
    retryAfterSeconds: retryAfterSeconds ?? null,
  });
}
