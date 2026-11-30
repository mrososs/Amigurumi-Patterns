import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ApiException } from '../utils/errors.ts';
import { loadConfig } from '../config/config.ts';
import { createDb } from '../db/client.ts';
import type { AppEnv } from '../env.ts';

/** Request id, config, db handle, structured access log. Logs never include headers, bodies or query strings. */
export const requestContext: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header('x-request-id');
  const requestId =
    incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming)
      ? incoming
      : `req_${crypto.randomUUID().replace(/-/g, '')}`;
  c.set('requestId', requestId);
  c.set('config', loadConfig(c.env));
  c.set('db', createDb(c.env.DB));
  c.set('principal', null);
  const started = Date.now();
  await next();
  c.res.headers.set('X-Request-Id', requestId);
  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'request',
      requestId,
      method: c.req.method,
      path: new URL(c.req.url).pathname,
      status: c.res.status,
      ms: Date.now() - started,
    }),
  );
};

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('X-Frame-Options', 'DENY');
  h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  if (c.var.config.environment !== 'local') {
    h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
};

/**
 * Exact-match origin allow-list. Credentials (the admin cookie) are only allowed for /admin routes.
 * A request from an unknown origin simply receives no CORS headers; it is never reflected.
 */
export const cors: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header('origin');
  const isAdmin = new URL(c.req.url).pathname.startsWith('/api/v1/admin');
  // Admin routes answer only to dashboard origins; the mobile app's origins get no CORS grant there.
  const list = isAdmin ? c.var.config.adminOrigins : c.var.config.allowedOrigins;
  const allowed = origin !== undefined && list.includes(origin);

  if (c.req.method === 'OPTIONS') {
    if (!allowed) return c.body(null, 204);
    return c.body(null, 204, {
      'Access-Control-Allow-Origin': origin,
      ...(isAdmin ? { 'Access-Control-Allow-Credentials': 'true' } : {}),
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amigurumi-Client,X-Request-Id',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    });
  }

  await next();
  c.res.headers.append('Vary', 'Origin');
  if (allowed) {
    c.res.headers.set('Access-Control-Allow-Origin', origin);
    if (isAdmin) c.res.headers.set('Access-Control-Allow-Credentials', 'true');
    c.res.headers.set('Access-Control-Expose-Headers', 'X-Request-Id,Retry-After,ETag');
  }
};

const MB = 1024 * 1024;

/** 1 MB for JSON bodies, 10 MB for the media content route. */
export const requestSizeLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const isMedia = /\/admin\/media\/uploads\/[^/]+\/content$/.test(new URL(c.req.url).pathname);
  const isAvatar = new URL(c.req.url).pathname === '/api/v1/me/avatar';
  const maxSize = isMedia ? 10 * MB : isAvatar ? 2 * MB + 4096 : MB;
  return bodyLimit({
    maxSize,
    onError: () => {
      throw new ApiException('payload_too_large', `Request body exceeds ${maxSize / MB} MB`);
    },
  })(c, next);
};
