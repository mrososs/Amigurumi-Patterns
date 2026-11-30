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

  constructor(init: {
    code: ClientErrorCode;
    status: number;
    message?: string;
    requestId?: string | null;
    details?: readonly FieldIssue[];
  }) {
    super(init.message ?? init.code);
    this.name = 'ApiClientError';
    this.code = init.code;
    this.status = init.status;
    this.requestId = init.requestId ?? null;
    this.details = init.details ?? [];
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

export function errorFromResponse(status: number, body: unknown): ApiClientError {
  const parsed = ApiErrorSchema.safeParse(body);
  if (parsed.success) {
    const { code, message, requestId, details } = parsed.data.error;
    return new ApiClientError({ code, status, message, requestId, details: details ?? [] });
  }
  return new ApiClientError({ code: 'unknown', status });
}
