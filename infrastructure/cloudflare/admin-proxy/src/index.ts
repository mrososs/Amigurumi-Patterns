/**
 * Same-origin front door for the admin dashboard.
 *
 * Why this exists: the admin session cookie is `__Host-amg_admin; Secure; HttpOnly; SameSite=Strict` (host-only, no Domain).
 * Browsers only send it to the exact host that set it, and `workers.dev` hosts are separate sites. So the dashboard must
 * call the API on ITS OWN origin. This Worker serves the dashboard's static files and forwards `/api/v1/*` to the API Worker
 * over a service binding. Nothing about the API's security is relaxed: the API still checks the session, the CSRF header,
 * the Origin allow-list (`ADMIN_ALLOWED_ORIGINS`) and its rate limits.
 *
 * It is deliberately thin and stateless: it forwards the request and response unchanged (including Cookie, Set-Cookie,
 * Origin and X-Amigurumi-Client), forwards only `/api/v1/*`, adds `Cache-Control: no-store` to admin responses, and never
 * stores or logs bodies, cookies or headers.
 */

export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface ProxyEnv {
  /** Service binding to the API Worker. */
  API: Fetcher;
  /** Static assets of the dashboard (Workers Static Assets). */
  ASSETS: Fetcher;
}

const API_PREFIX = '/api/v1/';

/** Hop-by-hop and connection-specific headers that must not be forwarded. */
const DROP_REQUEST_HEADERS = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade'];

export function isApiPath(pathname: string): boolean {
  if (!pathname.startsWith(API_PREFIX)) return false;
  // Reject traversal and encoded slashes/dots so a crafted path cannot escape the API prefix.
  if (/%2e|%2f|%5c|\\/i.test(pathname)) return false;
  return !pathname.split('/').some((segment) => segment === '..' || segment === '.');
}

export async function handle(request: Request, env: ProxyEnv): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname.startsWith('/api/') && !isApiPath(url.pathname)) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!isApiPath(url.pathname)) return env.ASSETS.fetch(request);

  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);
  // The edge already set the real client address; keep it so the API rate-limits the visitor, not the proxy.
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('cf-connecting-ip', clientIp);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const upstream = await env.API.fetch(
    new Request(url, {
      method: request.method,
      headers,
      body: hasBody ? request.body : null,
      redirect: 'manual',
      ...(hasBody ? { duplex: 'half' as const } : {}),
    }),
  );

  const response = new Response(upstream.body, upstream);
  if (url.pathname.startsWith('/api/v1/admin')) response.headers.set('Cache-Control', 'no-store');
  return response;
}

export default {
  fetch: (request: Request, env: ProxyEnv): Promise<Response> => handle(request, env),
};
