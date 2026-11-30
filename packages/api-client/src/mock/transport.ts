import type { z } from 'zod';
import { routes, type OperationId, type RouteDef } from '@amigurumi/contracts';
import { ApiClientError } from '../errors.ts';
import type { ApiRequest, ApiResponse, Transport } from '../types.ts';
import { createMockDb, type MockDb, type MockSeed } from './db.ts';
import { takeFault } from './faults.ts';
import { createHandlers } from './handlers/index.ts';
import { checkAccessToken } from './handlers/tokens.ts';
import {
  fail,
  type ErrorReply,
  type HandlerContext,
  type MockHandlers,
  type MockSession,
  type Reply,
} from './types.ts';

export interface MockTransportOptions {
  /** Artificial latency in ms so loading states are visible. Tests pass 0. */
  latency?: number;
  /** Start from this data instead of the default fixtures (tests). */
  seed?: MockSeed;
  /** Use an existing database, e.g. one created with `createMockDb()` and inspected by a test. */
  db?: MockDb;
  /** Clock, for tests that need a fixed "now". */
  now?: () => Date;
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
    const r = route.query.safeParse(request.query);
    if (r.success) parsed.query = r.data;
    else details.push(...issues(r.error));
  } else {
    for (const key of Object.keys(request.query)) {
      details.push({ path: key, message: 'Unknown query parameter' });
    }
  }
  if (route.body) {
    const r = route.body.safeParse(request.body);
    if (r.success) parsed.body = r.data;
    else details.push(...issues(r.error));
  }
  return details.length > 0 ? fail('validation_failed', 'Invalid request', details) : parsed;
}

/** Who is calling? Reader token for `user` routes, the transport's admin session for `admin` routes. */
function authenticate(
  route: RouteDef,
  request: ApiRequest,
  db: MockDb,
  now: Date,
): MockSession | ErrorReply | null {
  if (route.auth.kind === 'public') return null;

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

  const session = db.adminSession;
  if (!session || Date.parse(session.expiresAt) <= now.getTime()) {
    db.adminSession = null;
    return fail('unauthenticated', 'Administrator sign-in required');
  }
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

/**
 * Builds the in-browser API: an in-memory database seeded from fixtures plus one handler per operation.
 * State lives for the page session only and is never persisted.
 */
export function createMockBackend(options: MockTransportOptions = {}): MockBackend {
  const db = options.db ?? createMockDb(options.seed);
  const handlers: MockHandlers = createHandlers();
  const latency = options.latency ?? DEFAULT_LATENCY;
  const clock = options.now ?? (() => new Date());

  const transport: Transport = async (request): Promise<ApiResponse> => {
    const fault = takeFault(request.operationId);
    if (latency > 0) await new Promise((resolve) => setTimeout(resolve, latency));
    else await Promise.resolve();

    if (fault === 'network') throw new ApiClientError({ code: 'network', status: 0 });
    if (fault) {
      const reply = fail(fault, `Injected fault: ${fault}`);
      return { status: reply.status, body: reply.body };
    }

    const route = ROUTES.get(request.operationId);
    if (!route) {
      const reply = fail('not_found', `Unknown operation ${request.operationId}`);
      return { status: reply.status, body: reply.body };
    }

    const now = clock();
    const session = authenticate(route, request, db, now);
    if (isErrorReply(session)) return { status: session.status, body: session.body };

    const parsed = parseRequest(route, request);
    if (isErrorReply(parsed)) return { status: parsed.status, body: parsed.body };

    try {
      const handler = handlers[request.operationId] as (
        ctx: HandlerContext<OperationId>,
      ) => Reply<OperationId>;
      const reply = handler({
        input: parsed,
        session,
        now,
        db,
      } as unknown as HandlerContext<OperationId>);
      // Clone so a UI mutating a response can never corrupt the in-memory database.
      return { status: reply.status, body: structuredClone(reply.body) };
    } catch (error) {
      const reply = fail(
        'internal_error',
        error instanceof Error ? error.message : 'Unexpected mock error',
      );
      return { status: reply.status, body: reply.body };
    }
  };

  return { transport, db };
}

export function createMockTransport(options: MockTransportOptions = {}): Transport {
  return createMockBackend(options).transport;
}
