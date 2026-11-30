import { expect } from 'vitest';
import { routes, type AdminRole, type ErrorCode, type OperationId } from '@amigurumi/contracts';
import { createApiClient, type ApiClient } from '../client.ts';
import { isApiClientError } from '../errors.ts';
import type { ApiResponse } from '../types.ts';
import { designIndexOf, patternIdOf } from './fixtures/patterns.ts';
import { MOCK_CREDENTIALS } from './fixtures/readers.ts';
import { mockPutUpload } from './upload.ts';
import { createMockBackend, type MockBackend, type MockTransportOptions } from './transport.ts';

export interface Kit extends MockBackend {
  client: ApiClient;
}

/** A fresh mock backend plus a client that validates every response against its contract schema. */
export function createKit(options: Omit<MockTransportOptions, 'latency'> = {}): Kit {
  const backend = createMockBackend({ ...options, latency: 0 });
  const client = createApiClient({ transport: backend.transport, validateResponses: true });
  return { ...backend, client };
}

export async function signInDemo(kit: Kit): Promise<void> {
  await kit.client.call('login', { body: { ...MOCK_CREDENTIALS.reader } });
}

export async function signInAdmin(kit: Kit, role: AdminRole = 'owner'): Promise<void> {
  await kit.client.call('adminLogin', { body: { ...MOCK_CREDENTIALS.admins[role] } });
}

/** Registers a second reader so tests can prove one reader cannot see another's data. */
export async function registerReader(kit: Kit, email = 'other.reader@example.test'): Promise<void> {
  await kit.client.call('register', {
    body: {
      email,
      password: 'another-password-1',
      displayName: 'Other Reader',
      locale: 'en',
      acceptedTerms: true,
    },
  });
}

export async function expectApiError(
  promise: Promise<unknown>,
  code: ErrorCode,
  status?: number,
): Promise<void> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isApiClientError(error), `expected an ApiClientError, got ${String(error)}`).toBe(true);
  if (isApiClientError(error)) {
    expect(error.code).toBe(code);
    if (status !== undefined) expect(error.status).toBe(status);
  }
}

export const idOf = (key: string, locale: 'ar' | 'en'): string =>
  patternIdOf(designIndexOf(key), locale);

/** Calls the transport directly, below the client, to see raw status codes and bodies. */
export function raw(
  kit: Kit,
  operationId: OperationId,
  init: {
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    body?: unknown;
    accessToken?: string | null;
  } = {},
): Promise<ApiResponse> {
  const route = routes.find((r) => r.operationId === operationId);
  if (!route) throw new Error(`Unknown operation ${operationId}`);
  return kit.transport({
    operationId,
    method: route.method,
    path: route.path,
    params: init.params ?? {},
    query: init.query ?? {},
    body: init.body,
    accessToken: init.accessToken ?? null,
    kind: route.auth.kind,
  });
}

export const errorCode = (res: ApiResponse): string | undefined =>
  (res.body as { error?: { code?: string } } | null)?.error?.code;

/** A fake image of `bytes` bytes with the given MIME type (the mock checks type and size, not pixels). */
export const imageBlob = (bytes = 64, type = 'image/png'): Blob =>
  new Blob([new Uint8Array(bytes)], { type });

/** Admin media upload steps 1 and 2: asks for a target, then PUTs the blob to it. Returns the id and the PUT result. */
export async function uploadToTarget(kit: Kit, blob: Blob, fileName = 'upload.png') {
  const target = await kit.client.call('adminCreateMediaUpload', {
    body: {
      fileName,
      mimeType: blob.type === 'image/jpeg' || blob.type === 'image/webp' ? blob.type : 'image/png',
      bytes: Math.max(1, blob.size),
    },
  });
  const put = await mockPutUpload(target.uploadUrl, target.headers, blob);
  return { target, put };
}
