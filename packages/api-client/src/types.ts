import type { z } from 'zod';
import type { OperationId, Routes } from '@amigurumi/contracts';

export type RouteOf<Id extends OperationId> = Extract<Routes[number], { operationId: Id }>;

type ParamsInput<R> = R extends { params: infer P extends z.ZodType }
  ? { params: z.input<P> }
  : { params?: undefined };
type QueryInput<R> = R extends { query: infer Q extends z.ZodType }
  ? { query?: z.input<Q> }
  : { query?: undefined };
type BodyInput<R> = R extends { body: infer B extends z.ZodType }
  ? { body: z.input<B> }
  : { body?: undefined };

/** Everything a call may carry, derived from the route table. */
type BuildInput<R> = ParamsInput<R> & QueryInput<R> & BodyInput<R>;
export type CallInput<Id extends OperationId> =
  RouteOf<Id> extends infer R ? (R extends unknown ? BuildInput<R> : never) : never;

type SuccessStatus = 200 | 201 | 202;
type SuccessSchema<R> = R extends { responses: infer Rs }
  ? Rs[Extract<keyof Rs, SuccessStatus>]
  : never;

/** Parsed 2xx body type of an operation. */
export type CallOutput<Id extends OperationId> =
  SuccessSchema<RouteOf<Id>> extends z.ZodType<infer O> ? O : never;

/** True when every key of the input is optional, so the call can omit it. */
export type InputArgs<Id extends OperationId> =
  Partial<CallInput<Id>> extends CallInput<Id> ? [input?: CallInput<Id>] : [input: CallInput<Id>];

// ── Transport ─────────────────────────────────────────────────────────────

export interface ApiRequest {
  operationId: OperationId;
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  /** Path template with variables already substituted, relative to `/api/v1`. */
  path: string;
  /** The original path variables, for adapters that route by operation (mock). */
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  /** Bearer token for reader routes. Never set for admin routes (cookie session). */
  accessToken: string | null;
  kind: 'public' | 'user' | 'admin';
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** One function between the client and the world: real HTTP, or the in-browser mock. */
export type Transport = (request: ApiRequest) => Promise<ApiResponse>;
