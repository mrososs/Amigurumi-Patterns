import type { z } from 'zod';
import {
  routes,
  type JsonOperationId,
  type RawOperationId,
  type RouteDef,
} from '@amigurumi/contracts';
import { ApiClientError } from '../errors.ts';
import type { ApiRequest, ApiResponse, Transport } from '../types.ts';
import { createMockDb, type MockDb, type MockSeed } from './db.ts';
import { takeFault } from './faults.ts';
import { createHandlers } from './handlers/index.ts';
import { checkAccessToken } from './handlers/tokens.ts';
import { toLegacyShape } from './legacy.ts';
import {
  fail,
  type ErrorReply,
  type HandlerContext,
  type MockHandlers,
  type MockSession,
  type RawHandlerContext,
  type RawReply,
  type Reply,
} from './types.ts';
import { registerBackend } from './upload.ts';

export interface MockTransportOptions {
  /** Artificial latency in ms so loading states are visible. Tests pass 0. */
  latency?: number;
  /** Start from this data instead of the default fixtures (tests). */
  seed?: MockSeed;
  /** Use an existing database, e.g. one created with `createMockDb()` and inspected by a test. */
  db?: MockDb;
  /** Clock, for tests that need a fixed "now". */
  now?: () => Date;
  /**
   * Answer like an older server: leave out the optional fields added in contract update 1
   * (`MediaRef.licenseStatus`, `Category.cover`, `PatternDetail.favorited`). Proves clients tolerate their absence.
   */
  legacyShapes?: boolean;
}

export interface MockBackend {
  transport: Transport;
  /** The in-memory database behind the transport. Tests may read it; apps never should. */
  db: MockDb;
}

const DEFAULT_LATENCY = 300;
const ROUTES = new Map<string, RouteDef>(
  (routes as readonly RouteDef[]).map((r) => [r.operationId, r]),
);

function issues(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

interface Parsed {
  params: unknown;
  query: unknown;
  body: unknown;
}

/** Params, query and body are parsed with the route's schemas before any business logic, like the real API. */
function parseRequest(route: RouteDef, request: ApiRequest): Parsed | ErrorReply {
  const details: { path: string; message: string }[] = [];
  const parsed: Parsed = { params: {}, query: {}, body: undefined };

  if (route.params) {
    const r = route.params.safeParse(request.params);
    if (r.success) parsed.params = r.data;
    else details.push(...issues(r.error));
  }
  if (route.query) {
    // On the wire every query value is a string (the HTTP transport stringifies), so the mock does the same.
    const wire = Object.fromEntries(
      Object.entries(request.query).map(([key, value]) => [
        key,
        typeof value === 'boolean' || typeof value === 'number' ? String(value) : value,
      ]),
    );
    const r = route.query.safeParse(wire);
    if (r.success) parsed.query = r.data;
    else details.push(...issues(r.error));
  } else {
    for (const key of Object.keys(request.query)) {
      details.push({ path: key, message: 'Unknown query parameter' });
    }
  }
  // Raw routes carry bytes, not a JSON body: there is nothing to parse.
  if (route.body) {
    const r = route.body.safeParse(request.body);
    if (r.success) parsed.body = r.data;
    else details.push(...issues(r.error));
  }
  return details.length > 0 ? fail('validation_failed', 'Invalid request', details) : parsed;
}

/** The live administrator session of this transport (its "cookie"), or null when absent, revoked or expired. */
function liveAdminSession(db: MockDb, now: Date) {
  const session = db.adminSession;
  if (!session) return null;
  if (session.revokedAt !== null || Date.parse(session.expiresAt) <= now.getTime()) {
    db.adminSession = null;
    return null;
  }
  return session;
}

/**
 * Who is calling? Reader token for `user` routes, the transport's admin session for `admin` routes.
 * Public routes never fail, but still recognise a valid reader token (personalised responses) or the admin session.
 */
function authenticate(
  route: RouteDef,
  request: ApiRequest,
  db: MockDb,
  now: Date,
): MockSession | ErrorReply | null {
  if (route.auth.kind === 'public') {
    const check = checkAccessToken(db, request.accessToken, now);
    const reader = check.ok ? db.users.get(check.userId) : undefined;
    if (check.ok && reader?.status === 'active') {
      return { kind: 'user', userId: reader.id, sessionId: check.sessionId };
    }
    const session = liveAdminSession(db, now);
    const admin = session ? db.admins.get(session.adminId) : undefined;
    return admin?.status === 'active'
      ? { kind: 'admin', adminId: admin.id, role: admin.role }
      : null;
  }

  if (route.auth.kind === 'user') {
    const check = checkAccessToken(db, request.accessToken, now);
    if (!check.ok) return fail('unauthenticated', 'Missing, expired or revoked credentials');
    const user = db.users.get(check.userId);
    if (!user || user.status === 'deleted') {
      return fail('unauthenticated', 'Missing, expired or revoked credentials');
    }
    if (user.status === 'suspended') return fail('forbidden', 'This account is suspended');
    user.lastActiveAt = now.toISOString();
    return { kind: 'user', userId: user.id, sessionId: check.sessionId };
  }

  const session = liveAdminSession(db, now);
  if (!session) return fail('unauthenticated', 'Administrator sign-in required');
  const admin = db.admins.get(session.adminId);
  if (!admin || admin.status !== 'active') {
    db.adminSession = null;
    return fail('unauthenticated', 'Administrator account is disabled');
  }
  if (!route.auth.roles.includes(admin.role)) {
    return fail('forbidden', `Requires one of the roles: ${route.auth.roles.join(', ')}`);
  }
  session.lastUsedAt = now.toISOString();
  return { kind: 'admin', adminId: admin.id, role: admin.role };
}

const isErrorReply = (value: unknown): value is ErrorReply =>
  typeof value === 'object' && value !== null && 'status' in value && 'body' in value;

function errorResponse(reply: ErrorReply): ApiResponse {
  return { status: reply.status, body: reply.body, contentType: 'application/json' };
}

/**
 * Builds the in-browser API: an in-memory database seeded from fixtures plus one handler per operation.
 * State lives for the page session only and is never persisted.
 */
export function createMockBackend(options: MockTransportOptions = {}): MockBackend {
  const db = options.db ?? createMockDb(options.seed);
  const handlers: MockHandlers = createHandlers();
  const latency = options.latency ?? DEFAULT_LATENCY;
  const clock = options.now ?? (() => new Date());
  const legacy = options.legacyShapes ?? false;

  function runJson(
    route: RouteDef,
    parsed: Parsed,
    session: MockSession | null,
    now: Date,
  ): ApiResponse {
    const handler = handlers[route.operationId as JsonOperationId] as unknown as (
      ctx: HandlerContext<JsonOperationId>,
    ) => Reply<JsonOperationId>;
    const reply = handler({
      input: parsed,
      session,
      now,
      db,
    } as unknown as HandlerContext<JsonOperationId>);
    // Clone so a UI mutating a response can never corrupt the in-memory database.
    const body: unknown = structuredClone(reply.body);
    return {
      status: reply.status,
      body: legacy ? toLegacyShape(body) : body,
      contentType: 'application/json',
    };
  }

  function runRaw(
    route: RouteDef,
    request: ApiRequest,
    parsed: Parsed,
    session: MockSession | null,
    now: Date,
  ): ApiResponse {
    const handler = handlers[route.operationId as RawOperationId] as unknown as (
      ctx: RawHandlerContext<RawOperationId>,
    ) => RawReply;
    // A Content-Type header wins over the Blob's own type, exactly like a real PUT.
    const raw = request.rawBody;
    const upload = raw
      ? raw.data.type === raw.contentType
        ? raw.data
        : new Blob([raw.data], { type: raw.contentType })
      : undefined;
    const reply = handler({
      input: { params: parsed.params, query: parsed.query, ...(upload ? { upload } : {}) },
      session,
      now,
      db,
    } as unknown as RawHandlerContext<RawOperationId>);
    if (reply.body instanceof Blob) {
      return {
        status: reply.status,
        body: reply.body,
        contentType: reply.contentType ?? reply.body.type,
      };
    }
    const body: unknown = structuredClone(reply.body);
    return { status: reply.status, body, contentType: reply.contentType ?? 'application/json' };
  }

  const transport: Transport = async (request): Promise<ApiResponse> => {
    const fault = takeFault(request.operationId);
    if (latency > 0) await new Promise((resolve) => setTimeout(resolve, latency));
    else await Promise.resolve();

    if (fault === 'network') throw new ApiClientError({ code: 'network', status: 0 });
    if (fault) return errorResponse(fail(fault, `Injected fault: ${fault}`));

    const route = ROUTES.get(request.operationId);
    if (!route) return errorResponse(fail('not_found', `Unknown operation ${request.operationId}`));

    const now = clock();
    const session = authenticate(route, request, db, now);
    if (isErrorReply(session)) return errorResponse(session);

    const parsed = parseRequest(route, request);
    if (isErrorReply(parsed)) return errorResponse(parsed);

    try {
      return route.raw
        ? runRaw(route, request, parsed, session, now)
        : runJson(route, parsed, session, now);
    } catch (error) {
      return errorResponse(
        fail('internal_error', error instanceof Error ? error.message : 'Unexpected mock error'),
      );
    }
  };

  const backend: MockBackend = { transport, db };
  registerBackend(backend);
  return backend;
}

export function createMockTransport(options: MockTransportOptions = {}): Transport {
  return createMockBackend(options).transport;
}
