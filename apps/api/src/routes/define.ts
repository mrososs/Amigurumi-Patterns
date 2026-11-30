import type { Context } from 'hono';
import type { z } from 'zod';
import type { JsonOperationId, OperationId, Routes } from '@amigurumi/contracts';
import type { AppConfig } from '../config/config.ts';
import type { Db } from '../db/client.ts';
import type { AdminPrincipal, AppEnv, UserPrincipal } from '../env.ts';
import { unauthenticated } from '../utils/errors.ts';

type RouteOf<I extends OperationId> = Extract<Routes[number], { operationId: I }>;

type ParamsOf<R> = R extends { params: infer P extends z.ZodType } ? z.output<P> : undefined;
type QueryOf<R> = R extends { query: infer Q extends z.ZodType } ? z.output<Q> : undefined;
type BodyOf<R> = R extends { body: infer B extends z.ZodType } ? z.output<B> : undefined;

type SuccessStatus<R> = R extends { responses: infer Rs }
  ? Extract<keyof Rs, 200 | 201 | 202>
  : never;
/** The body type of the route's first 2xx response, taken from its contract schema. */
export type SuccessBody<R> = R extends { responses: infer Rs }
  ? SuccessStatus<R> extends infer K
    ? K extends keyof Rs
      ? Rs[K] extends z.ZodType
        ? z.output<Rs[K]>
        : never
      : never
    : never
  : never;

export interface Ctx<I extends OperationId> {
  c: Context<AppEnv>;
  db: Db;
  config: AppConfig;
  requestId: string;
  params: ParamsOf<RouteOf<I>>;
  query: QueryOf<RouteOf<I>>;
  body: BodyOf<RouteOf<I>>;
  /** Set for `user` routes (and optionally for public ones). */
  user: UserPrincipal | undefined;
  /** Set for `admin` routes. */
  admin: AdminPrincipal | undefined;
}

export type Handler<I extends OperationId> = (
  ctx: Ctx<I>,
) => Promise<SuccessBody<RouteOf<I>>> | SuccessBody<RouteOf<I>>;

/** Every operation is optional here so modules can be registered incrementally; a test reports anything missing. */
export type HandlerMap = { [I in JsonOperationId]?: Handler<I> };

/** The signed-in reader. Present on every `user` route; throws if a handler is wired to the wrong route kind. */
export function requireUser(ctx: { user: UserPrincipal | undefined }): UserPrincipal {
  if (!ctx.user) throw unauthenticated();
  return ctx.user;
}

export function requireAdmin(ctx: { admin: AdminPrincipal | undefined }): AdminPrincipal {
  if (!ctx.admin) throw unauthenticated();
  return ctx.admin;
}
