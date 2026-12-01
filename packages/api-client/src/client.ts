import type { z } from 'zod';
import {
  routes,
  type AuthTokens,
  type JsonOperationId,
  type OperationId,
  type RawOperationId,
  type RouteDef,
} from '@amigurumi/contracts';
import { ApiClientError, errorFromResponse, isApiClientError } from './errors.ts';
import { createMemoryTokenStore, hasAccessToken, type TokenStore } from './tokens.ts';
import type {
  ApiRequest,
  ApiResponse,
  CallInput,
  CallOutput,
  InputArgs,
  RouteOf,
  Transport,
} from './types.ts';

const ROUTES = new Map<string, RouteDef>(
  (routes as readonly RouteDef[]).map((r) => [r.operationId, r]),
);

export function getRoute<Id extends OperationId>(id: Id): RouteOf<Id> {
  const route = ROUTES.get(id);
  if (!route) throw new Error(`Unknown operation ${id}`);
  return route as unknown as RouteOf<Id>;
}

export interface ApiClientOptions {
  transport: Transport;
  tokens?: TokenStore;
  /** Parse every 2xx body with its contract schema. On in development and tests, off in production builds. */
  validateResponses?: boolean;
  /** Called when the refresh token is rejected for good: the app should route to sign-in. */
  onSessionLost?: () => void;
  /**
   * Called when a sign-in or sign-up succeeded, BEFORE the new tokens are stored. `previousUserId` is the account the
   * store held until now (when it knows): if it differs, the app clears everything that belongs to that account here.
   */
  onSignIn?: (event: { userId: string; previousUserId: string | null }) => void;
}

/** Input for operations whose request or response body is raw bytes (avatar upload, media content). */
export interface RawInput {
  params?: Record<string, string>;
  query?: Record<string, unknown>;
  /** The image bytes for upload operations. */
  upload?: Blob;
}

export interface RawResult {
  status: number;
  /** Bytes for download operations (`getMyAvatar`, `getMedia`). `null` for 304 or when the body is JSON. */
  blob: Blob | null;
  /** Parsed JSON for upload operations that answer with JSON (`uploadMyAvatar` answers with the `User`). */
  json: unknown;
}

export interface ApiClient {
  call<Id extends JsonOperationId>(id: Id, ...args: InputArgs<Id>): Promise<CallOutput<Id>>;
  /** Operations with non-JSON bodies. Same authentication and refresh behaviour as `call`. */
  callRaw(id: RawOperationId, input?: RawInput): Promise<RawResult>;
  readonly tokens: TokenStore;
}

function substitute(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    encodeURIComponent(params[name] ?? ''),
  );
}

function issuesOf(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

const AUTH_ISSUING: ReadonlySet<OperationId> = new Set(['register', 'login']);

/**
 * Public routes whose answer is richer for a signed-in reader (`PatternDetail.favorited`). The token is attached when
 * present; if the server rejects it (expired) the call is repeated as a guest, so a stale token can never break a public page.
 */
const OPTIONAL_AUTH: ReadonlySet<OperationId> = new Set(['getPattern']);

interface SendInput {
  params?: unknown;
  query?: unknown;
  body?: unknown;
  upload?: Blob;
  /** Send without credentials even if a token is stored. */
  anonymous?: boolean;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const tokens = options.tokens ?? createMemoryTokenStore();
  let refreshing: Promise<AuthTokens | 'unchanged'> | null = null;

  /** The access token to send, or null when there is none yet (a pair restored from storage has not been refreshed). */
  function currentAccessToken(): string | null {
    const held = tokens.get();
    return held && hasAccessToken(held) ? held.accessToken : null;
  }

  async function send(id: OperationId, route: RouteDef, input: SendInput): Promise<ApiResponse> {
    const params = (route.params ? route.params.parse(input.params ?? {}) : {}) as Record<
      string,
      string
    >;
    const query: Record<string, unknown> = route.query ? route.query.parse(input.query ?? {}) : {};

    let body: unknown;
    if (route.body) {
      const parsed = route.body.safeParse(input.body);
      if (!parsed.success) {
        throw new ApiClientError({
          code: 'validation_failed',
          status: 400,
          details: issuesOf(parsed.error),
        });
      }
      body = parsed.data;
    }

    const request: ApiRequest = {
      operationId: id,
      method: route.method,
      path: substitute(route.path, params),
      params,
      query,
      body,
      ...(input.upload
        ? {
            rawBody: {
              data: input.upload,
              contentType: input.upload.type || 'application/octet-stream',
            },
          }
        : {}),
      ...(route.raw?.response ? { expect: 'blob' as const } : {}),
      accessToken:
        route.auth.kind === 'user' || (OPTIONAL_AUTH.has(id) && input.anonymous !== true)
          ? currentAccessToken()
          : null,
      kind: route.auth.kind,
    };
    return options.transport(request);
  }

  async function rotate(): Promise<AuthTokens | 'unchanged'> {
    const current = tokens.get();
    if (!current) return 'unchanged';
    try {
      const route = getRoute('refresh');
      const res = await send('refresh', route, { body: { refreshToken: current.refreshToken } });
      if (res.status === 409) return 'unchanged';
      if (res.status !== 200) throw errorFromResponse(res.status, res.body, res.retryAfterSeconds);
      const parsed = (route as unknown as RouteDef).responses[200] as z.ZodType<AuthTokens>;
      const next = parsed.parse(res.body);
      tokens.set(next);
      // The server rotated the refresh token: the old one is now a theft alarm. Make the new one durable BEFORE it is
      // used, before waiting requests continue and before anything can kill the app with only the old one stored.
      await tokens.flush?.();
      return next;
    } catch (error) {
      if (isApiClientError(error) && (error.status === 401 || error.status === 403)) {
        // Only forget the pair that was rejected: another sign-in may have replaced it while the request was away.
        if (tokens.get()?.refreshToken === current.refreshToken) {
          tokens.set(null);
          await tokens.flush?.();
          options.onSessionLost?.();
        }
        return 'unchanged';
      }
      throw error;
    }
  }

  /**
   * One refresh at a time: parallel 401s share a single rotation (avoids a false reuse alarm).
   *
   * - 200: new pair stored and made durable (`tokens.flush`) before this resolves.
   * - 401 / 403: the refresh token is dead → sign out and notify.
   * - 409: another refresh won the race; the session is NOT revoked → keep the current tokens, no sign-out.
   * - network error / 5xx / 429: transient → keep the tokens, surface the error, never sign the reader out.
   */
  function refresh(): Promise<AuthTokens | 'unchanged'> {
    if (refreshing) return refreshing;
    const run: Promise<AuthTokens | 'unchanged'> = rotate().finally(() => {
      if (refreshing === run) refreshing = null;
    });
    refreshing = run;
    return run;
  }

  /**
   * Sends, and on an expired access token refreshes once and retries once.
   * A pair restored from storage has no access token yet: the first request refreshes before it is sent.
   */
  async function execute(id: OperationId, route: RouteDef, input: SendInput): Promise<ApiResponse> {
    if (route.auth.kind === 'user' && tokens.get() && !hasAccessToken(tokens.get())) {
      await refresh();
    }
    const used = currentAccessToken();
    const owner = tokens.userId?.() ?? null;
    let res = await send(id, route, input);
    if (res.status === 401 && route.auth.kind === 'user' && tokens.get()) {
      // Another request may already have refreshed while this one was in flight: then just retry with the new token.
      const renewed = currentAccessToken() !== used ? 'elsewhere' : await refresh();
      // Never replay a request under a different account that signed in meanwhile.
      const sameAccount = (tokens.userId?.() ?? null) === owner;
      if (sameAccount && (renewed !== 'unchanged' || currentAccessToken() !== used)) {
        res = await send(id, route, input);
      }
    }
    if (res.status === 401 && OPTIONAL_AUTH.has(id) && tokens.get() && input.anonymous !== true) {
      res = await send(id, route, { ...input, anonymous: true });
    }
    return res;
  }

  function validate(route: RouteDef, id: OperationId, res: ApiResponse): unknown {
    const schema =
      route.responses[res.status] ?? route.responses[200] ?? route.responses[201] ?? null;
    if (options.validateResponses && schema) {
      const parsed = schema.safeParse(res.body);
      if (!parsed.success) {
        throw new ApiClientError({
          code: 'internal_error',
          status: res.status,
          message: `Response for ${id} does not match its contract`,
          details: issuesOf(parsed.error),
        });
      }
      return parsed.data;
    }
    return res.body;
  }

  async function call<Id extends JsonOperationId>(
    id: Id,
    ...args: InputArgs<Id>
  ): Promise<CallOutput<Id>> {
    const route = getRoute(id) as unknown as RouteDef;
    const input = (args[0] ?? {}) as CallInput<Id>;

    const res = await execute(id, route, input);
    if (res.status < 200 || res.status >= 300) {
      throw errorFromResponse(res.status, res.body, res.retryAfterSeconds);
    }

    // Sign-in style responses carry the token pair; keep it for subsequent calls.
    if (AUTH_ISSUING.has(id)) {
      const body = res.body as { user?: { id?: unknown }; tokens?: AuthTokens } | null;
      const issued = body?.tokens;
      if (issued) {
        const userId = typeof body.user?.id === 'string' ? body.user.id : undefined;
        if (userId) options.onSignIn?.({ userId, previousUserId: tokens.userId?.() ?? null });
        tokens.set(issued, userId);
        // Durable before the caller continues (a sign-in that is lost on a quick close would look like a crash).
        await tokens.flush?.();
      }
    }
    if (id === 'refresh') {
      tokens.set(res.body as AuthTokens);
      await tokens.flush?.();
    }
    if (id === 'logout' || id === 'deleteMe') {
      tokens.set(null);
      await tokens.flush?.();
    }

    return validate(route, id, res) as CallOutput<Id>;
  }

  async function callRaw(id: RawOperationId, input: RawInput = {}): Promise<RawResult> {
    const route = getRoute(id) as unknown as RouteDef;
    const res = await execute(id, route, input);
    if (res.status === 304) return { status: 304, blob: null, json: null };
    if (res.status < 200 || res.status >= 300) {
      throw errorFromResponse(res.status, res.body, res.retryAfterSeconds);
    }
    if (res.body instanceof Blob) return { status: res.status, blob: res.body, json: null };
    return { status: res.status, blob: null, json: validate(route, id, res) };
  }

  return { call, callRaw, tokens };
}

export { isApiClientError };
