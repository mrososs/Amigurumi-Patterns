// Verifies the DEPLOYED dashboard Worker's admin flow end to end, over HTTP, through the dashboard origin:
//   sign in -> cookie attributes -> authenticated admin reads -> sign out -> the cookie no longer works.
// Uses the temporary test owner from the git-ignored `.env.e2e.local` (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD).
// Credentials are never printed. Read-only on staging data apart from the sign-in session it creates and ends.
//
//   node scripts/probe-staging-admin.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DASHBOARD =
  process.env.E2E_DASHBOARD_ORIGIN ??
  'https://amigurumi-admin-staging.amigurumi-patterns.workers.dev';
const envFile = resolve(import.meta.dirname, '../../../.env.e2e.local');
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^"|"$/g, '')]),
);
const email = env.E2E_ADMIN_EMAIL;
const password = env.E2E_ADMIN_PASSWORD;
if (!email || !password)
  throw new Error('E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD missing from .env.e2e.local');

let failures = 0;
const check = (ok, label, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
};

const headers = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: DASHBOARD,
  'X-Amigurumi-Client': 'admin',
};
const call = (path, init = {}) =>
  fetch(`${DASHBOARD}/api/v1${path}`, {
    redirect: 'manual',
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });

// 1. wrong password is refused without revealing which part was wrong
const bad = await call('/admin/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email, password: `${password}-wrong` }),
});
const badBody = await bad.text();
check(bad.status === 401, 'wrong password is refused', `status ${String(bad.status)}`);
check(!badBody.includes(email), 'the error does not echo the email address');

// 2. sign in
const login = await call('/admin/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email, password }),
});
check(
  login.status === 200,
  'sign-in through the dashboard origin',
  `status ${String(login.status)}`,
);
const setCookie = login.headers.getSetCookie?.() ?? [];
const cookieLine = setCookie.find((c) => c.startsWith('__Host-amg_admin='));
check(Boolean(cookieLine), 'session cookie is __Host-amg_admin');
if (cookieLine) {
  const attrs = cookieLine.toLowerCase();
  check(attrs.includes('httponly'), 'cookie is HttpOnly');
  check(attrs.includes('secure'), 'cookie is Secure');
  check(attrs.includes('samesite=strict'), 'cookie is SameSite=Strict');
  check(
    attrs.includes('path=/') && !attrs.includes('domain='),
    'cookie has Path=/ and no Domain (required by the __Host- prefix)',
  );
}
const loginBody = await login.text();
check(
  !/refresh|accessToken|token/i.test(loginBody) || !/"(accessToken|refreshToken)"/.test(loginBody),
  'the sign-in response carries no bearer tokens',
);
const cookie = cookieLine ? cookieLine.split(';')[0] : '';

// 3. authenticated reads
const me = await call('/admin/auth/me', { headers: { Cookie: cookie } });
const meJson = me.ok ? await me.json() : null;
check(me.status === 200, 'GET /admin/auth/me with the cookie', `status ${String(me.status)}`);
check(
  meJson?.admin?.role === 'owner' || meJson?.role === 'owner',
  'the test account has the owner role',
);
for (const [label, path] of [
  ['patterns list', '/admin/patterns?pageSize=5'],
  ['media list', '/admin/media?pageSize=5'],
  ['categories', '/categories'],
  ['settings', '/admin/settings'],
]) {
  const res = await call(path, { headers: { Cookie: cookie } });
  check(res.status === 200, `GET ${label} (authenticated)`, `status ${String(res.status)}`);
}

// 4. CSRF guard: a state-changing call from another origin is refused and must not end the session; a foreign
//    origin is never granted CORS access to the response
const foreignGet = await call('/admin/auth/me', {
  headers: { Cookie: cookie, Origin: 'https://evil.example' },
});
const acao = foreignGet.headers.get('access-control-allow-origin');
check(
  acao !== 'https://evil.example' && acao !== '*',
  'a foreign origin is not granted CORS access to admin responses',
  'ACAO=' + String(acao),
);
const foreignPost = await call('/admin/auth/logout', {
  method: 'POST',
  headers: { Cookie: cookie, Origin: 'https://evil.example' },
  body: '{}',
});
check(
  foreignPost.status === 401 || foreignPost.status === 403,
  'a state-changing request from another origin is refused',
  'status ' + String(foreignPost.status),
);
const stillIn = await call('/admin/auth/me', { headers: { Cookie: cookie } });
check(
  stillIn.status === 200,
  'the refused cross-origin sign-out did not end the session',
  'status ' + String(stillIn.status),
);
const noClientHeader = await call('/admin/auth/logout', {
  method: 'POST',
  headers: { Cookie: cookie, 'X-Amigurumi-Client': '' },
  body: '{}',
});
check(
  noClientHeader.status === 401 || noClientHeader.status === 403 || noClientHeader.status === 400,
  'a state-changing request without the admin client header is refused',
  'status ' + String(noClientHeader.status),
);
const stillIn2 = await call('/admin/auth/me', { headers: { Cookie: cookie } });
check(
  stillIn2.status === 200,
  'the session survives the refused request',
  'status ' + String(stillIn2.status),
);

// 5. sign out ends the session
const out = await call('/admin/auth/logout', {
  method: 'POST',
  headers: { Cookie: cookie },
  body: '{}',
});
check(out.status === 200, 'sign-out', `status ${String(out.status)}`);
const after = await call('/admin/auth/me', { headers: { Cookie: cookie } });
check(
  after.status === 401,
  'the old cookie no longer works after sign-out',
  `status ${String(after.status)}`,
);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${String(failures)} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
