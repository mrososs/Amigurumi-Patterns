import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import type { ApiError } from '@amigurumi/contracts';
import type { AppEnv } from './env.ts';
import { cors, requestContext, requestSizeLimit, securityHeaders } from './middleware/platform.ts';
import { handlers } from './modules/index.ts';
import { mountExtras } from './modules/extras.ts';
import { mountRaw } from './modules/raw.ts';
import { registerRoutes, zodDetails } from './routes/register.ts';
import { ApiException } from './utils/errors.ts';

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // Order matters: context first (it creates request id/config/db), then headers/CORS, then size limit.
  app.use('*', requestContext);
  app.use('*', securityHeaders);
  app.use('*', cors);
  app.use('/api/*', requestSizeLimit);

  mountExtras(app);
  mountRaw(app);
  registerRoutes(app, handlers);

  app.notFound((c) => {
    const body: ApiError = {
      error: { code: 'not_found', message: 'Route not found', requestId: c.var.requestId },
    };
    return c.json(body, 404);
  });

  app.onError((err, c) => {
    const requestId = c.var.requestId;
    let status = 500;
    let body: ApiError['error'] = {
      code: 'internal_error',
      message: 'Internal server error',
      requestId,
    };
    const headers: Record<string, string> = {};

    if (err instanceof ApiException) {
      status = err.status;
      body = {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      };
      Object.assign(headers, err.headers);
    } else if (err instanceof ZodError) {
      status = 400;
      body = {
        code: 'validation_failed',
        message: 'Invalid request',
        requestId,
        details: zodDetails(err),
      };
    } else if (err instanceof HTTPException) {
      status = err.status === 413 ? 413 : err.status;
      body = {
        code:
          err.status === 413
            ? 'payload_too_large'
            : err.status === 401
              ? 'unauthenticated'
              : 'validation_failed',
        message: err.message,
        requestId,
      };
    } else {
      // Unexpected: log the error class and message only. Never the request, headers, body or SQL parameters.
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'unhandled_error',
          requestId,
          name: err instanceof Error ? err.name : 'unknown',
          message: err instanceof Error ? err.message.slice(0, 300) : 'non-error thrown',
        }),
      );
    }

    for (const [k, v] of Object.entries(headers)) c.header(k, v);
    c.header('Cache-Control', 'no-store');
    return c.json({ error: body } satisfies ApiError, status as ContentfulStatusCode);
  });

  return app;
}
