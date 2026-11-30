import {
  createApiClient,
  type ApiClient,
  type ApiRequest,
  type ApiResponse,
  type Transport,
} from '@amigurumi/api-client';
import type { AdminPattern, ErrorCode } from '@amigurumi/contracts';

type Handler = (request: ApiRequest) => ApiResponse | Promise<ApiResponse>;

export interface FakeApi {
  client: ApiClient;
  /** Every request in order. */
  requests: ApiRequest[];
  /** Requests for one operation. */
  calls: (operationId: string) => ApiRequest[];
  /** Replace the answer to one operation. */
  on: (operationId: string, handler: Handler) => void;
}

export function ok(body: unknown, status = 200): ApiResponse {
  return { status, body };
}

const STATUS: Partial<Record<ErrorCode, number>> = {
  revision_conflict: 409,
  content_unsafe: 422,
  validation_failed: 400,
  not_found: 404,
  internal_error: 500,
};

export function apiError(
  code: ErrorCode,
  details?: readonly { path: string; message: string }[],
): ApiResponse {
  return {
    status: STATUS[code] ?? 500,
    body: {
      error: { code, message: code, requestId: 'req_test', ...(details ? { details } : {}) },
    },
  };
}

/** The real API's stale-revision answer: the stored revision travels in `details[0].message`. */
export function revisionConflict(current: number): ApiResponse {
  return apiError('revision_conflict', [{ path: 'revision', message: String(current) }]);
}

/** A real `ApiClient` over a scripted transport: error mapping and request building are the production code. */
export function createFakeApi(handlers: Record<string, Handler> = {}): FakeApi {
  const table = new Map(Object.entries(handlers));
  const requests: ApiRequest[] = [];
  const transport: Transport = async (request) => {
    requests.push(request);
    const handler = table.get(request.operationId);
    if (!handler) return apiError('internal_error');
    return handler(request);
  };
  return {
    client: createApiClient({ transport }),
    requests,
    calls: (operationId) => requests.filter((r) => r.operationId === operationId),
    on: (operationId, handler) => {
      table.set(operationId, handler);
    },
  };
}

/** The pattern the fake API returns after a write: same pattern, revision bumped when an article is sent. */
export function applyUpdate(base: AdminPattern, body: unknown): AdminPattern {
  const patch = (body ?? {}) as Partial<AdminPattern>;
  const fields = Object.fromEntries(
    Object.entries(patch).filter(([key]) => key !== 'expectedRevision'),
  );
  return { ...base, ...fields, article: patch.article ?? base.article };
}
