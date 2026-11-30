import { describe, expect, it } from 'vitest';
import { handle, isApiPath, type Fetcher } from '../src/index.ts';

function recorder(respond: (req: Request) => Response) {
  const seen: Request[] = [];
  const fetcher: Fetcher = {
    fetch: (req) => {
      seen.push(req);
      return Promise.resolve(respond(req));
    },
  };
  return { fetcher, seen };
}

const asset = () =>
  recorder(() => new Response('<html>spa</html>', { headers: { 'content-type': 'text/html' } }));

describe('admin proxy', () => {
  it('serves non-API paths from the static assets and never calls the API', async () => {
    const api = recorder(() => new Response('api'));
    const assets = asset();
    const res = await handle(new Request('https://admin.test/patterns/123'), {
      API: api.fetcher,
      ASSETS: assets.fetcher,
    });
    expect(await res.text()).toContain('spa');
    expect(api.seen).toHaveLength(0);
  });

  it('forwards /api/v1/* with cookie, origin, CSRF header and client IP intact', async () => {
    const api = recorder(
      () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
    );
    const res = await handle(
      new Request('https://admin.test/api/v1/admin/settings?x=1', {
        method: 'PATCH',
        headers: {
          cookie: '__Host-amg_admin=abc',
          origin: 'https://admin.test',
          'x-amigurumi-client': 'admin',
          'content-type': 'application/json',
          'cf-connecting-ip': '203.0.113.9',
          host: 'admin.test',
        },
        body: '{"voiceReaderEnabled":false}',
      }),
      { API: api.fetcher, ASSETS: asset().fetcher },
    );
    expect(res.status).toBe(200);
    const forwarded = api.seen[0] ?? new Request('https://missing.invalid');
    expect(forwarded.method).toBe('PATCH');
    expect(new URL(forwarded.url).pathname + new URL(forwarded.url).search).toBe(
      '/api/v1/admin/settings?x=1',
    );
    expect(forwarded.headers.get('cookie')).toBe('__Host-amg_admin=abc');
    expect(forwarded.headers.get('origin')).toBe('https://admin.test');
    expect(forwarded.headers.get('x-amigurumi-client')).toBe('admin');
    expect(forwarded.headers.get('cf-connecting-ip')).toBe('203.0.113.9');
    expect(await forwarded.text()).toBe('{"voiceReaderEnabled":false}');
  });

  it('passes Set-Cookie and the status through unchanged, and marks admin responses no-store', async () => {
    const cookie = '__Host-amg_admin=tok; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600';
    const api = recorder(
      () =>
        new Response('{}', {
          status: 200,
          headers: { 'set-cookie': cookie, 'cache-control': 'public' },
        }),
    );
    const res = await handle(
      new Request('https://admin.test/api/v1/admin/auth/login', { method: 'POST', body: '{}' }),
      { API: api.fetcher, ASSETS: asset().fetcher },
    );
    expect(res.headers.get('set-cookie')).toBe(cookie);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('does not touch caching of public API responses (media keeps its ETag policy)', async () => {
    const api = recorder(
      () => new Response('img', { headers: { 'cache-control': 'public, no-cache', etag: '"x"' } }),
    );
    const res = await handle(new Request('https://admin.test/api/v1/media/abc'), {
      API: api.fetcher,
      ASSETS: asset().fetcher,
    });
    expect(res.headers.get('cache-control')).toBe('public, no-cache');
    expect(res.headers.get('etag')).toBe('"x"');
  });

  it('relays upstream errors and redirects without following them', async () => {
    const api = recorder(
      () =>
        new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } }),
    );
    const res = await handle(new Request('https://admin.test/api/v1/patterns'), {
      API: api.fetcher,
      ASSETS: asset().fetcher,
    });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://elsewhere.example/');
  });

  it('answers 404 for crafted /api paths and never reaches the API or the assets', async () => {
    const api = recorder(() => new Response('api'));
    const assets = asset();
    for (const path of [
      '/api/other',
      '/api/v1/../secret',
      '/api/v1/%2e%2e/x',
      '/api/v1/a%2Fb',
      '/api/',
    ]) {
      const res = await handle(new Request(`https://admin.test${path}`), {
        API: api.fetcher,
        ASSETS: assets.fetcher,
      });
      expect(res.status, path).toBe(404);
    }
    expect(api.seen).toHaveLength(0);
    expect(assets.seen).toHaveLength(0);
  });

  it('classifies API paths strictly', () => {
    expect(isApiPath('/api/v1/patterns')).toBe(true);
    expect(isApiPath('/api/v2/patterns')).toBe(false);
    expect(isApiPath('/index.html')).toBe(false);
  });
});
