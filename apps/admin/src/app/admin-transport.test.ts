import { describe, expect, it } from 'vitest';
import type { ApiRequest } from '@amigurumi/api-client';
import { createAdminHttpTransport } from './admin-transport.ts';

function request(overrides: Partial<ApiRequest>): ApiRequest {
  return {
    operationId: 'adminLogin',
    method: 'post',
    path: '/admin/auth/login',
    params: {},
    query: {},
    body: { email: 'a@example.test', password: 'x' },
    accessToken: null,
    kind: 'public',
    ...overrides,
  };
}

function capture() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init: init ?? {} });
    return Promise.resolve(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  return { calls, fetchImpl };
}

describe('admin HTTP transport', () => {
  it('sends the sign-in call with credentials so the browser keeps the session cookie', async () => {
    const { calls, fetchImpl } = capture();
    const transport = createAdminHttpTransport({ baseUrl: 'http://api.test', fetchImpl });
    // `adminLogin` is a `public` route in the contract: without this wrapper credentials would be omitted.
    await transport(request({}));
    expect(calls[0]?.url).toBe('http://api.test/api/v1/admin/auth/login');
    expect(calls[0]?.init.credentials).toBe('include');
    expect((calls[0]?.init.headers as Record<string, string>)['X-Amigurumi-Client']).toBe('admin');
  });

  it('keeps credentials on for every other admin route', async () => {
    const { calls, fetchImpl } = capture();
    const transport = createAdminHttpTransport({ baseUrl: 'http://api.test', fetchImpl });
    await transport(
      request({
        operationId: 'adminListPatterns',
        method: 'get',
        path: '/admin/patterns',
        kind: 'admin',
        body: undefined,
      }),
    );
    expect(calls[0]?.init.credentials).toBe('include');
  });

  it('never reads the browser HTTP cache, so a just-created category is listed straight away', async () => {
    const { calls, fetchImpl } = capture();
    const transport = createAdminHttpTransport({ baseUrl: 'http://api.test', fetchImpl });
    await transport(
      request({
        operationId: 'listCategories',
        method: 'get',
        path: '/categories',
        body: undefined,
      }),
    );
    expect(calls[0]?.init.cache).toBe('no-store');
  });

  it('leaves non-admin routes alone (reader routes never carry the admin cookie)', async () => {
    const { calls, fetchImpl } = capture();
    const transport = createAdminHttpTransport({ baseUrl: 'http://api.test', fetchImpl });
    await transport(
      request({
        operationId: 'listCategories',
        method: 'get',
        path: '/categories',
        body: undefined,
      }),
    );
    expect(calls[0]?.init.credentials).toBe('omit');
  });
});
