// Controlled smoke test for a DEPLOYED environment. Creates two throwaway reader accounts with random emails and deletes them at the end.
// Usage: node scripts/smoke-staging.mjs https://amigurumi-api-staging.<subdomain>.workers.dev
// Optional admin checks: SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD in the environment (never on the command line).
// This is a LIVE test against the real Worker and D1, not a mocked one.
import { randomUUID } from 'node:crypto';

const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https:\/\/amigurumi-api-staging\.[a-z0-9-]+\.workers\.dev$/.test(base)) {
  console.error(
    'Refusing to run: the target must be https://amigurumi-api-staging.<subdomain>.workers.dev',
  );
  process.exit(2);
}

const results = [];
let serverErrors = 0;
let expectedUnavailableCount = 0;
const slow = [];

async function call(path, { method = 'GET', token, cookie, json, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (cookie) h.cookie = cookie;
  if (json !== undefined) h['content-type'] = 'application/json';
  const started = performance.now();
  const res = await fetch(base + path, {
    method,
    headers: h,
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const ms = Math.round(performance.now() - started);
  const text = await res.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  // A deliberate 503 {error.code: "unavailable"} (e.g. media while R2 is not enabled) is expected; anything else >= 500
  // (including Cloudflare's own CPU-limit error page, which is not JSON) is a real failure.
  const expectedUnavailable = res.status === 503 && body?.error?.code === 'unavailable';
  if (expectedUnavailable) expectedUnavailableCount += 1;
  else if (res.status >= 500) serverErrors += 1;
  if (ms > 1500) slow.push(`${method} ${path} ${ms}ms`);
  return { status: res.status, headers: res.headers, body, ms };
}

function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
}

const email = (tag) => `smoke-${tag}-${randomUUID().slice(0, 8)}@example.test`;
const password = `Smoke-${randomUUID()}`;

// ── Probes ────────────────────────────────────────────────────────────────
const health = await call('/health');
check('GET /health 200 {status:ok}', health.status === 200 && health.body?.status === 'ok');
check(
  'security headers present',
  health.headers.get('x-content-type-options') === 'nosniff' &&
    health.headers.get('x-frame-options') === 'DENY' &&
    !!health.headers.get('strict-transport-security'),
);
const ready = await call('/ready');
check(
  'GET /ready reports database ok',
  ready.status === 200 && ready.body?.checks?.database === 'ok',
);
check(
  'health/ready reveal no configuration',
  !/account|database_id|secret|staging|version/i.test(JSON.stringify([health.body, ready.body])),
);

// ── Public catalogue and draft isolation ──────────────────────────────────
const list = await call('/api/v1/patterns');
const slugs = (list.body?.items ?? []).map((p) => p.slug).sort();
check(
  'catalogue lists only published patterns',
  list.status === 200 && JSON.stringify(slugs) === JSON.stringify(['arnab-nayem', 'sleepy-bunny']),
  JSON.stringify(slugs),
);
const draftId = '0197a1f0-0000-7000-8000-00000000b003';
const scheduledId = '0197a1f0-0000-7000-8000-00000000b004';
const publishedId = '0197a1f0-0000-7000-8000-00000000b001';
check('draft detail is 404', (await call(`/api/v1/patterns/${draftId}`)).status === 404);
check('scheduled detail is 404', (await call(`/api/v1/patterns/${scheduledId}`)).status === 404);
const detail = await call(`/api/v1/patterns/${publishedId}`);
check(
  'published detail has article + category',
  detail.status === 200 &&
    detail.body?.article?.revision === 1 &&
    detail.body?.category?.slug === 'animals',
);
check(
  'search finds Arabic text with alef variants',
  (await call(`/api/v1/patterns/search?q=${encodeURIComponent('الارنب')}`)).body?.items?.length ===
    1,
);
check(
  'search ignores draft text',
  (await call('/api/v1/patterns/search?q=Secret')).body?.items?.length === 0,
);
check(
  'SQL metacharacters in search are inert',
  (await call(`/api/v1/patterns/search?q=${encodeURIComponent("' OR 1=1 --")}`)).status === 200,
);
check(
  'unknown route is a JSON 404',
  (await call('/api/v1/nope')).body?.error?.code === 'not_found',
);
check('invalid query rejected 400', (await call('/api/v1/patterns?pageSize=999')).status === 400);

// ── Readers: auth lifecycle (password hashing runs here: watch for CPU-limit 5xx) ──
const a = { email: email('a') };
const b = { email: email('b') };
for (const u of [a, b]) {
  const reg = await call('/api/v1/auth/register', {
    method: 'POST',
    json: { email: u.email, password, displayName: 'Smoke', locale: 'en', acceptedTerms: true },
  });
  check(
    `register ${u === a ? 'A' : 'B'} (${reg.ms} ms)`,
    reg.status === 201,
    `status ${reg.status} ${JSON.stringify(reg.body?.error ?? '')}`,
  );
  u.token = reg.body?.tokens?.accessToken;
  u.refresh = reg.body?.tokens?.refreshToken;
  u.id = reg.body?.user?.id;
}
const login = await call('/api/v1/auth/login', {
  method: 'POST',
  json: { email: a.email, password },
});
check(`login (${login.ms} ms)`, login.status === 200, `status ${login.status}`);
check(
  'wrong password → 401',
  (
    await call('/api/v1/auth/login', {
      method: 'POST',
      json: { email: a.email, password: 'wrong-password-xx' },
    })
  ).status === 401,
);
check('/me requires a token', (await call('/api/v1/me')).status === 401);
check(
  '/me returns own profile',
  (await call('/api/v1/me', { token: a.token })).body?.email === a.email,
);

const rot = await call('/api/v1/auth/refresh', {
  method: 'POST',
  json: { refreshToken: a.refresh },
});
check('refresh rotates the token pair', rot.status === 200 && rot.body?.refreshToken !== a.refresh);
// Contract update 2: a second use of the rotated token within 5 s is a concurrent request (409, session untouched);
// a replay AFTER that window is treated as theft and revokes the whole session.
const concurrent = await call('/api/v1/auth/refresh', {
  method: 'POST',
  json: { refreshToken: a.refresh },
});
check('immediate reuse is a concurrent-refresh conflict (409)', concurrent.status === 409);
check(
  'the session survives a concurrent refresh',
  (await call('/api/v1/me', { token: rot.body?.accessToken })).status === 200,
);
await new Promise((resolve) => setTimeout(resolve, 5500));
const replay = await call('/api/v1/auth/refresh', {
  method: 'POST',
  json: { refreshToken: a.refresh },
});
check('replayed refresh token (after the grace window) is rejected', replay.status === 401);
check(
  'reuse revoked the whole session',
  (await call('/api/v1/me', { token: rot.body?.accessToken })).status === 401,
);
const relog = await call('/api/v1/auth/login', {
  method: 'POST',
  json: { email: a.email, password },
});
a.token = relog.body?.tokens?.accessToken;
a.refresh = relog.body?.tokens?.refreshToken;

// ── Private data: ownership ───────────────────────────────────────────────
const noteId = randomUUID();
const anchor = {
  blockId: 'b_intro___',
  start: 0,
  end: 6,
  quote: 'Cotton',
  prefix: '',
  suffix: ' yarn, a 2.5 mm hook',
  articleRevision: 1,
};
const put = await call(`/api/v1/me/notes/${noteId}`, {
  method: 'PUT',
  token: a.token,
  json: { patternId: publishedId, anchor, body: 'SMOKE PRIVATE NOTE', color: 'yellow' },
});
check('reader A saves a private note', put.status === 200);
check(
  'reader B cannot list it',
  JSON.stringify((await call('/api/v1/me/notes', { token: b.token })).body).includes(
    'SMOKE PRIVATE NOTE',
  ) === false,
);
check(
  'reader B cannot overwrite it (404)',
  (
    await call(`/api/v1/me/notes/${noteId}`, {
      method: 'PUT',
      token: b.token,
      json: { patternId: publishedId, anchor, body: 'HIJACK', color: 'pink' },
    })
  ).status === 404,
);
check(
  'reader B cannot delete it (404)',
  (await call(`/api/v1/me/notes/${noteId}`, { method: 'DELETE', token: b.token })).status === 404,
);
check(
  'note intact for A',
  (await call('/api/v1/me/notes', { token: a.token })).body?.items?.[0]?.body ===
    'SMOKE PRIVATE NOTE',
);
check(
  'draft cannot be favourited',
  (await call(`/api/v1/me/favorites/${draftId}`, { method: 'PUT', token: a.token })).status === 404,
);
check(
  'favourite a published pattern',
  (await call(`/api/v1/me/favorites/${publishedId}`, { method: 'PUT', token: a.token })).status ===
    200,
);
const prog = await call(`/api/v1/me/progress/${publishedId}`, {
  method: 'PUT',
  token: a.token,
  json: { scrollRatio: 0.4, blockId: 'b_head____', articleRevision: 1 },
});
check('save reading progress', prog.status === 200 && prog.body?.scrollRatio === 0.4);
check(
  'B has no progress for it',
  (await call(`/api/v1/me/progress/${publishedId}`, { token: b.token })).status === 404,
);

// ── Admin surface ─────────────────────────────────────────────────────────
check('admin route without cookie → 401', (await call('/api/v1/admin/patterns')).status === 401);
check(
  'reader token rejected on admin route',
  (await call('/api/v1/admin/patterns', { token: a.token })).status === 401,
);
check(
  'admin login without CSRF header → 403',
  (
    await call('/api/v1/admin/auth/login', {
      method: 'POST',
      json: { email: 'x@example.test', password: 'wrong-password-xx' },
    })
  ).status === 403,
);
const evil = await call('/api/v1/patterns', { headers: { origin: 'https://evil.example' } });
check(
  'CORS does not allow unknown origins',
  evil.headers.get('access-control-allow-origin') === null,
);
const okOrigin = await call('/api/v1/patterns', { headers: { origin: 'http://localhost:4200' } });
check(
  'CORS allows the listed admin origin',
  okOrigin.headers.get('access-control-allow-origin') === 'http://localhost:4200',
);
const upload = await call('/api/v1/admin/media/uploads', {
  method: 'POST',
  json: { fileName: 'a.png', mimeType: 'image/png', bytes: 10 },
});
check('media upload target requires admin', upload.status === 401);
check(
  'private media is 404',
  (await call('/api/v1/media/0197a1f0-0000-7000-8000-00000000e002')).status === 404 ||
    (await call('/api/v1/media/0197a1f0-0000-7000-8000-00000000e002')).status === 503,
);

if (process.env.SMOKE_ADMIN_EMAIL && process.env.SMOKE_ADMIN_PASSWORD) {
  const login = await call('/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'x-amigurumi-client': 'admin', origin: 'http://localhost:4200' },
    json: { email: process.env.SMOKE_ADMIN_EMAIL, password: process.env.SMOKE_ADMIN_PASSWORD },
  });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  check(`admin login (${login.ms} ms)`, login.status === 200 && !!cookie, `status ${login.status}`);
  if (cookie) {
    check(
      'admin sees drafts',
      (await call('/api/v1/admin/patterns', { cookie })).body?.total === 4,
    );
    const users = await call('/api/v1/admin/users', { cookie });
    check(
      'admin user list exposes no private content',
      !JSON.stringify(users.body).includes('SMOKE PRIVATE NOTE'),
    );
    const mutate = await call('/api/v1/admin/patterns/' + draftId + '/unpublish', {
      method: 'POST',
      cookie,
      headers: { origin: 'http://localhost:4200' },
    });
    check('admin mutation without CSRF header → 403', mutate.status === 403);
    // ── Media (R2): upload, verification, access control, withdrawal, deletion ──
    const adminH = { 'x-amigurumi-client': 'admin', origin: 'http://localhost:4200' };
    const png = Uint8Array.from(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    );
    const target = await call('/api/v1/admin/media/uploads', {
      method: 'POST',
      cookie,
      headers: adminH,
      json: { fileName: '../../smoke.png', mimeType: 'image/png', bytes: png.byteLength },
    });
    check(
      'media upload target issued (R2 enabled)',
      target.status === 201,
      `status ${target.status} ${JSON.stringify(target.body?.error ?? '')}`,
    );
    if (target.status === 201) {
      const put = (url, bytes, type = 'image/png') =>
        fetch(url, { method: 'PUT', headers: { 'content-type': type }, body: bytes });
      const fake = await put(target.body.uploadUrl, new Uint8Array(png.byteLength).fill(0x20));
      check('fake image bytes rejected at upload', fake.status === 400, `status ${fake.status}`);
      const wrongType = await put(target.body.uploadUrl, png, 'image/jpeg');
      check(
        'wrong content-type rejected (415)',
        wrongType.status === 415,
        `status ${wrongType.status}`,
      );
      const forged = await put(
        target.body.uploadUrl.replace(/signature=[0-9a-f]+/, 'signature=' + '0'.repeat(64)),
        png,
      );
      check(
        'forged upload signature rejected (403)',
        forged.status === 403,
        `status ${forged.status}`,
      );
      const good = await put(target.body.uploadUrl, png);
      check('valid PNG uploaded to R2', good.status === 200, `status ${good.status}`);
      const done = await call(`/api/v1/admin/media/${target.body.mediaId}/complete`, {
        method: 'POST',
        cookie,
        headers: adminH,
        json: {
          altText: { en: 'Smoke image' },
          licenseStatus: 'confirmed',
          licenseSource: 'smoke test',
        },
      });
      check(
        'upload verified: size, type and dimensions read from the file',
        done.status === 200 && done.body?.width === 1 && done.body?.height === 1,
        `status ${done.status}`,
      );
      const mediaId = target.body.mediaId;
      check(
        'pending/unpublished media is 404 to the public',
        (await call(`/api/v1/media/${mediaId}`)).status === 404,
      );
      const adminGet = await fetch(`${base}/api/v1/media/${mediaId}`, { headers: { cookie } });
      const bytes = new Uint8Array(await adminGet.arrayBuffer());
      check(
        'admin can read the draft media, private cache',
        adminGet.status === 200 &&
          adminGet.headers.get('cache-control') === 'private, no-store' &&
          bytes.byteLength === png.byteLength,
      );

      const slug = 'smoke-' + randomUUID().slice(0, 8);
      const created = await call('/api/v1/admin/patterns', {
        method: 'POST',
        cookie,
        headers: adminH,
        json: {
          slug,
          locale: 'en',
          title: 'Smoke pattern',
          summary: 'Temporary smoke test pattern.',
          coverMediaId: mediaId,
          categoryId: '0197a1f0-0000-7000-8000-00000000c001',
          tagIds: [],
          difficulty: 'easy',
          designer: { name: 'Smoke', url: null },
          credits: [],
          protected: true,
          article: {
            schemaVersion: 1,
            revision: 1,
            content: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  attrs: { id: 'b_smoke001' },
                  content: [{ type: 'text', text: 'Smoke text.' }],
                },
              ],
            },
          },
        },
      });
      check(
        'draft pattern created with the uploaded cover',
        created.status === 201,
        `status ${created.status} ${JSON.stringify(created.body?.error ?? '')}`,
      );
      const pid = created.body?.id;
      if (pid) {
        check(
          'media of a draft stays private',
          (await call(`/api/v1/media/${mediaId}`)).status === 404,
        );
        const pub = await call(`/api/v1/admin/patterns/${pid}/publish`, {
          method: 'POST',
          cookie,
          headers: adminH,
          json: { expectedRevision: 1 },
        });
        check(
          'pattern published',
          pub.status === 200 && pub.body?.status === 'published',
          `status ${pub.status}`,
        );
        const publicImage = await fetch(`${base}/api/v1/media/${mediaId}`);
        const publicBytes = new Uint8Array(await publicImage.arrayBuffer());
        check(
          'published media is public and must be revalidated (no-cache + ETag)',
          publicImage.status === 200 &&
            publicImage.headers.get('cache-control') === 'public, no-cache' &&
            !!publicImage.headers.get('etag') &&
            publicImage.headers.get('content-type') === 'image/png' &&
            publicBytes.byteLength === png.byteLength,
        );
        const revalidated = await fetch(`${base}/api/v1/media/${mediaId}`, {
          headers: { 'if-none-match': publicImage.headers.get('etag') ?? '' },
        });
        check('revalidation answers 304 without a body', revalidated.status === 304);
        const detail = await call(`/api/v1/patterns/${pid}`);
        check(
          'pattern detail resolves the cover URL to this API',
          detail.body?.cover?.variants?.[0]?.url?.startsWith(base + '/api/v1/media/'),
        );
        await call(`/api/v1/admin/patterns/${pid}/unpublish`, {
          method: 'POST',
          cookie,
          headers: adminH,
        });
        check(
          'unpublish withdraws the media again',
          (await call(`/api/v1/media/${mediaId}`)).status === 404,
        );
        check(
          'media in use cannot be deleted (409)',
          (
            await call(`/api/v1/admin/media/${mediaId}`, {
              method: 'DELETE',
              cookie,
              headers: adminH,
            })
          ).status === 409,
        );
        check(
          'delete the smoke pattern',
          (
            await call(`/api/v1/admin/patterns/${pid}`, {
              method: 'DELETE',
              cookie,
              headers: adminH,
            })
          ).status === 200,
        );
      }
      check(
        'delete the smoke media (removes the R2 object)',
        (
          await call(`/api/v1/admin/media/${mediaId}`, {
            method: 'DELETE',
            cookie,
            headers: adminH,
          })
        ).status === 200,
      );
      check(
        'deleted media is gone',
        (await fetch(`${base}/api/v1/media/${mediaId}`, { headers: { cookie } })).status === 404,
      );
    }

    await call('/api/v1/admin/auth/logout', {
      method: 'POST',
      cookie,
      headers: { 'x-amigurumi-client': 'admin', origin: 'http://localhost:4200' },
    });
    check(
      'admin session ends on logout',
      (await call('/api/v1/admin/auth/me', { cookie })).status === 401,
    );
  }
}

// ── Contract update 2 (only when the deployed Worker already contains it) ───
// Feature-detected, so this script stays usable against an older deployment. Rate limits are never cleared: every run uses
// fresh random accounts, and the staging environment scales per-IP limits (RATE_LIMIT_MULTIPLIER) instead.
const update2 = (await call('/api/v1/admin/settings')).status === 401; // 404 on a Worker without update 2
if (!update2) {
  console.log(
    'SKIP  contract update 2 checks: the deployed Worker predates update 2 (deploy first)',
  );
} else {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  check(
    'avatar is private: anonymous read → 401',
    (await call('/api/v1/me/avatar')).status === 401,
  );
  const put = await fetch(base + '/api/v1/me/avatar', {
    method: 'PUT',
    headers: { authorization: 'Bearer ' + a.token, 'content-type': 'image/png' },
    body: PNG,
  });
  check('reader can upload an avatar', put.status === 200, 'status ' + put.status);
  const got = await fetch(base + '/api/v1/me/avatar', {
    headers: { authorization: 'Bearer ' + a.token },
  });
  check(
    'owner reads the avatar with private, no-store caching',
    got.status === 200 && got.headers.get('cache-control') === 'private, no-store',
  );
  check(
    'reader B cannot read reader A’s avatar',
    (await fetch(base + '/api/v1/me/avatar', { headers: { authorization: 'Bearer ' + b.token } }))
      .status === 404,
  );
  check(
    'a non-image body is rejected',
    (
      await fetch(base + '/api/v1/me/avatar', {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + a.token, 'content-type': 'image/png' },
        body: Buffer.from('not an image at all'),
      })
    ).status === 400,
  );
  check(
    'email verification rejects an invalid token',
    (await call('/api/v1/auth/verify-email', { method: 'POST', json: { token: 'x'.repeat(24) } }))
      .status === 400,
  );
  check(
    'password shorter than 10 is rejected at registration',
    (
      await call('/api/v1/auth/register', {
        method: 'POST',
        json: {
          email: email('short'),
          password: 'only9char',
          displayName: 'S',
          locale: 'en',
          acceptedTerms: true,
        },
      })
    ).status === 400,
  );
}

// ── Cleanup: account deletion is itself a test ────────────────────────────
for (const [label, u] of [
  ['A', a],
  ['B', b],
]) {
  const del = await call('/api/v1/me', { method: 'DELETE', token: u.token });
  check(`delete reader ${label}`, del.status === 200, `status ${del.status}`);
  check(
    `deleted reader ${label} is locked out`,
    (await call('/api/v1/me', { token: u.token })).status === 401,
  );
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed against ${base}`);
console.log(`unexpected 5xx responses: ${serverErrors}`);
console.log(`expected 503 unavailable (R2 not enabled): ${expectedUnavailableCount}`);
if (slow.length) console.log(`Slow (>1.5 s): ${slow.join('; ')}`);
process.exit(failed.length === 0 && serverErrors === 0 ? 0 : 1);
