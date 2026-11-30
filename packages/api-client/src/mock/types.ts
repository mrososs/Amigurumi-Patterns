import type { z } from 'zod';
import type { AdminRole, ApiError, ErrorCode, OperationId } from '@amigurumi/contracts';
import type { CallOutput, RouteOf } from '../types.ts';
import type { MockDb } from './db.ts';

/** Who the mock believes is calling, derived from the (fake) bearer token or admin cookie. */
export type MockSession =
  | { kind: 'user'; userId: string; sessionId: string }
  | { kind: 'admin'; adminId: string; role: AdminRole };

type Out<S> = S extends z.ZodType ? z.output<S> : never;
type ParamsOf<R> = R extends { params: infer P } ? Out<P> : Record<string, never>;
type QueryOf<R> = R extends { query: infer Q } ? Out<Q> : Record<string, never>;
type BodyOf<R> = R extends { body: infer B } ? Out<B> : undefined;

/** The request after the route's Zod schemas ran: defaults applied, numbers coerced. */
export interface ParsedInput<Id extends OperationId> {
  params: ParamsOf<RouteOf<Id>>;
  query: QueryOf<RouteOf<Id>>;
  body: BodyOf<RouteOf<Id>>;
}

export interface HandlerContext<Id extends OperationId> {
  /** Already parsed with the route's Zod schemas, exactly like the real API would. */
  input: ParsedInput<Id>;
  /** `null` on public routes. Authenticated routes never reach a handler without one. */
  session: MockSession | null;
  now: Date;
  db: MockDb;
}

export type SuccessReply<Id extends OperationId> = {
  status: 200 | 201 | 202;
  body: CallOutput<Id>;
};
export type ErrorReply = { status: number; body: ApiError };
export type Reply<Id extends OperationId> = SuccessReply<Id> | ErrorReply;

export type Handler<Id extends OperationId> = (ctx: HandlerContext<Id>) => Reply<Id>;

/** A group of handlers for a subset of operations. Groups are spread into the complete table. */
export type HandlerGroup<Ids extends OperationId> = { [Id in Ids]: Handler<Id> };

/**
 * Every operation in the route table needs a handler. Because this is a mapped type over `OperationId`,
 * adding a route to `@amigurumi/contracts` makes the build fail until the mock implements it.
 */
export type MockHandlers = { [Id in OperationId]: Handler<Id> };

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

let requestCounter = 0;

export function fail(
  code: ErrorCode,
  message: string,
  details?: { path: string; message: string }[],
): ErrorReply {
  requestCounter += 1;
  return {
    status: STATUS[code],
    body: {
      error: {
        code,
        message,
        requestId: `mock_${requestCounter.toString(36).padStart(6, '0')}`,
        ...(details ? { details } : {}),
      },
    },
  };
}
