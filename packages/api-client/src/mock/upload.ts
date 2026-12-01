import { API_BASE_PATH, type ApiError } from '@amigurumi/contracts';
import { absoluteUrl } from './fixtures/photos.ts';
import type { MockDb } from './db.ts';
import type { MockBackend } from './transport.ts';

/** 64 hex characters from a string: eight independent FNV-1a rounds. Mock-grade, not a real MAC. */
function hex64(input: string): string {
  let out = '';
  for (let round = 0; round < 8; round += 1) {
    let h = (2166136261 ^ Math.imul(round + 1, 0x9e3779b1)) >>> 0;
    for (let i = 0; i < input.length; i += 1)
      h = Math.imul(h ^ input.charCodeAt(i), 16777619) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return out;
}

export function signUpload(db: MockDb, mediaId: string, expires: number): string {
  return hex64(`${db.uploadSecret}:${mediaId}:${expires}`);
}

export function isValidUploadSignature(
  db: MockDb,
  mediaId: string,
  expires: number,
  signature: string,
): boolean {
  return signature === signUpload(db, mediaId, expires);
}

/** The signed target `adminCreateMediaUpload` hands out. The mock transport recognises it again in `mockPutUpload`. */
export function buildUploadUrl(db: MockDb, mediaId: string, expiresAtMs: number): string {
  const expires = Math.floor(expiresAtMs / 1000);
  const signature = signUpload(db, mediaId, expires);
  return absoluteUrl(
    `${API_BASE_PATH}/admin/media/uploads/${mediaId}/content?expires=${expires}&signature=${signature}`,
  );
}

// Backends that exist on this page, so the helper can find the one that issued an upload target.
const backends = new Set<WeakRef<MockBackend>>();

export function registerBackend(backend: MockBackend): void {
  backends.add(new WeakRef(backend));
}

const CONTENT_PATH = /\/admin\/media\/uploads\/([^/]+)\/content$/u;

export interface MockPutResult {
  status: number;
  ok: boolean;
  /** The API error body when the upload was refused. */
  error: ApiError | null;
}

/**
 * Step 2 of the media upload in mock mode: the equivalent of `fetch(uploadUrl, { method: 'PUT', headers, body })`.
 * The mock has no network, so the admin UI calls this with the `uploadUrl` and `headers` it got from
 * `adminCreateMediaUpload`. It finds the mock backend that signed the URL and runs the real
 * `adminUploadMediaContent` handler (signature, expiry, type and size checks).
 */
export async function mockPutUpload(
  url: string,
  headers: Record<string, string>,
  blob: Blob,
): Promise<MockPutResult> {
  const target = new URL(url);
  const id = CONTENT_PATH.exec(target.pathname)?.[1];
  if (!id) throw new Error('Not a mock upload URL');
  const expires = Number(target.searchParams.get('expires'));
  const signature = target.searchParams.get('signature') ?? '';

  let chosen: MockBackend | undefined;
  for (const ref of backends) {
    const backend = ref.deref();
    if (!backend) backends.delete(ref);
    else if (isValidUploadSignature(backend.db, id, expires, signature)) chosen = backend;
  }
  if (!chosen) {
    // Unknown target: ask the newest backend, which answers 403 for a bad signature.
    for (const ref of backends) chosen = ref.deref() ?? chosen;
  }
  if (!chosen) throw new Error('No mock backend is running');

  const contentType = headers['content-type'] ?? headers['Content-Type'] ?? blob.type;
  const response = await chosen.transport({
    operationId: 'adminUploadMediaContent',
    method: 'put',
    path: `/admin/media/uploads/${id}/content`,
    params: { id },
    query: { expires, signature },
    body: undefined,
    rawBody: { data: blob, contentType },
    accessToken: null,
    kind: 'public',
  });
  const ok = response.status >= 200 && response.status < 300;
  return { status: response.status, ok, error: ok ? null : (response.body as ApiError) };
}
