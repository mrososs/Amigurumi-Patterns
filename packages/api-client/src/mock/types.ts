import type { AdminRole, ApiError, ErrorCode, OperationId } from '@amigurumi/contracts';
import type { CallInput, CallOutput } from '../types.ts';

/** Who the mock believes is calling, derived from the (fake) bearer token or admin cookie. */
export type MockSession =
  { kind: 'user'; userId: string } | { kind: 'admin'; adminId: string; role: AdminRole };

export interface HandlerContext<Id extends OperationId> {
  /** Already parsed with the route's Zod schemas, exactly like the real API would. */
  input: CallInput<Id>;
  session: MockSession | null;
  now: Date;
}

export type SuccessReply<Id extends OperationId> = {
  status: 200 | 201 | 202;
  body: CallOutput<Id>;
};
export type ErrorReply = { status: number; body: ApiError };
export type Reply<Id extends OperationId> = SuccessReply<Id> | ErrorReply;

/**
 * Every operation in the route table needs a handler. Because this is a mapped type over `OperationId`,
 * adding a route to `@amigurumi/contracts` makes the build fail until the mock implements it.
 */
export type MockHandlers = {
  [Id in OperationId]: (ctx: HandlerContext<Id>) => Reply<Id> | Promise<Reply<Id>>;
};

export function ok<Id extends OperationId>(
  body: CallOutput<Id>,
  status: 200 | 201 | 202 = 200,
): SuccessReply<Id> {
  return { status, body };
}

const STATUS: Record<ErrorCode, number> = {
  validation_failed: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  revision_conflict: 409,
  content_unsafe: 422,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  internal_error: 500,
  unavailable: 503,
};

export function fail(
  code: ErrorCode,
  message: string,
  details?: { path: string; message: string }[],
): ErrorReply {
  return {
    status: STATUS[code],
    body: {
      error: {
        code,
        message,
        requestId: `mock_${Math.random().toString(36).slice(2, 10)}`,
        ...(details ? { details } : {}),
      },
    },
  };
}
