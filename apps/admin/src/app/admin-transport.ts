import { createHttpTransport, type Transport } from '@amigurumi/api-client';

/**
 * Admin sessions are an HttpOnly cookie, so every `/admin/*` request must be sent with `credentials: 'include'`,
 * including the sign-in call itself: the browser ignores `Set-Cookie` on a cross-origin response unless the request
 * that received it asked for credentials. The route table marks `adminLogin` as `public` (no credentials needed to
 * call it), and the shared transport decides `credentials` from that kind, so the login response's cookie would be
 * dropped and every later call would answer 401. Here the dashboard marks the whole `/admin/` path space as `admin`.
 *
 * The dashboard also never reads from the browser's HTTP cache (`cache: 'no-store'`): it lists categories and tags
 * through the public catalogue routes, which are answered with `Cache-Control: public, max-age=60`. Without this an
 * administrator who just created a category would not see it in the list for a minute.
 */
export function createAdminHttpTransport(options: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Transport {
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const inner = createHttpTransport({
    baseUrl: options.baseUrl,
    clientKind: 'admin',
    fetchImpl: (input, init) => doFetch(input, { ...init, cache: 'no-store' }),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
  });
  return (request) =>
    inner(request.path.startsWith('/admin/') ? { ...request, kind: 'admin' } : request);
}
