// Verifies the two dedicated client demo accounts with REAL authentication requests against staging.
// Reads the private credentials file (outside every git repo) in memory only: the only things printed are PASS/FAIL,
// HTTP statuses, the account role and the public URLs. No email address, password, token or cookie is ever printed.
//
//   node scripts/verify-demo-accounts.mjs [path-to-DEMO-CREDENTIALS.txt]
//
// Sign-in creates one session per account; the script signs out again so it leaves nothing behind.
import { readFileSync } from 'node:fs';

const file =
  process.argv[2] ?? 'D:/projects/Amigurumi-Client-Delivery-PRIVATE/DEMO-CREDENTIALS.txt';
const lines = readFileSync(file, 'utf8').split(/\r?\n/);

/** Values of "Label: value" lines between two section headers, by label (case-insensitive). */
function section(startIndex, endIndex) {
  const out = {};
  for (const line of lines.slice(startIndex, endIndex)) {
    const idx = line.indexOf(':');
    if (idx > 0 && idx <= 40)
      out[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
  }
  return out;
}
const firstLabelIndex = (label, from = 0) =>
  lines.findIndex(
    (l, i) => i >= from && l.trim().toLowerCase().startsWith(`${label.toLowerCase()}:`),
  );

const urlLine = firstLabelIndex('url');
const apiLine = firstLabelIndex('api');
if (urlLine < 0 || apiLine < 0)
  throw new Error('credentials file has an unexpected layout (no URL / API label)');
const owner = section(urlLine, apiLine);
const reader = section(apiLine, lines.length);

let failures = 0;
const check = (ok, label, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
};

// a value may carry a trailing note ("https://... (built into the demo APK)"): take the URL token only
const urlOf = (value) => (value ?? '').split(/\s+/)[0].replace(/\/$/, '');
const dashboard = urlOf(owner.url);
const api = urlOf(reader.api);
console.log(`dashboard: ${dashboard}`);
console.log(`api:       ${api}`);

// ── reader (mobile app account) ──────────────────────────────────────────────────────────────────
{
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Amigurumi-Client': 'mobile',
  };
  const login = await fetch(`${api}/api/v1/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: reader.email,
      password: reader.password,
      deviceLabel: 'demo account check',
    }),
  });
  check(login.status === 200, 'reader: POST /auth/login', `status ${String(login.status)}`);
  if (login.ok) {
    const body = await login.json();
    const auth = { ...headers, Authorization: `Bearer ${body.tokens.accessToken}` };
    const me = await fetch(`${api}/api/v1/me`, { headers: auth });
    const meBody = me.ok ? await me.json() : null;
    check(
      me.status === 200 && meBody?.status === 'active',
      'reader: GET /me is an active account',
      `status ${String(me.status)}, account ${String(meBody?.status)}`,
    );
    check(
      typeof meBody?.emailVerifiedAt === 'string' ||
        reader['works without email verification'] !== undefined,
      'reader: usable without an email service',
      `emailVerified=${String(typeof meBody?.emailVerifiedAt === 'string')}`,
    );
    for (const [label, path] of [
      ['favourites', '/me/favorites?pageSize=1'],
      ['notebook', '/me/notebook/notes?pageSize=1'],
      ['notes', '/me/notes'],
      ['library progress', '/me/progress'],
    ]) {
      const res = await fetch(`${api}/api/v1${path}`, { headers: auth });
      check(
        res.status === 200,
        `reader: personal feature "${label}" is available`,
        `status ${String(res.status)}`,
      );
    }
    const out = await fetch(`${api}/api/v1/auth/logout`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ refreshToken: body.tokens.refreshToken }),
    });
    check(
      out.status === 200,
      'reader: sign-out ends this check session',
      `status ${String(out.status)}`,
    );
  }
}

// ── owner (dashboard account), through the dashboard origin like the browser ───────────────────────
{
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Origin: dashboard,
    'X-Amigurumi-Client': 'admin',
  };
  const login = await fetch(`${dashboard}/api/v1/admin/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: owner.email, password: owner.password }),
  });
  check(
    login.status === 200,
    'owner: POST /admin/auth/login through the dashboard origin',
    `status ${String(login.status)}`,
  );
  const cookie = (login.headers.getSetCookie?.() ?? [])
    .find((c) => c.startsWith('__Host-amg_admin='))
    ?.split(';')[0];
  check(Boolean(cookie), 'owner: HttpOnly session cookie issued');
  if (cookie) {
    const me = await fetch(`${dashboard}/api/v1/admin/auth/me`, {
      headers: { ...headers, Cookie: cookie },
    });
    const meBody = me.ok ? await me.json() : null;
    const role = meBody?.admin?.role ?? meBody?.role;
    check(
      me.status === 200 && role === 'owner',
      'owner: GET /admin/auth/me has the owner role',
      `status ${String(me.status)}, role ${String(role)}`,
    );
    for (const [label, path] of [
      ['patterns', '/admin/patterns?pageSize=1'],
      ['media library', '/admin/media?pageSize=1'],
      ['settings', '/admin/settings'],
    ]) {
      const res = await fetch(`${dashboard}/api/v1${path}`, {
        headers: { ...headers, Cookie: cookie },
      });
      check(res.status === 200, `owner: "${label}" is available`, `status ${String(res.status)}`);
    }
    const out = await fetch(`${dashboard}/api/v1/admin/auth/logout`, {
      method: 'POST',
      headers: { ...headers, Cookie: cookie },
      body: '{}',
    });
    check(
      out.status === 200,
      'owner: sign-out ends this check session',
      `status ${String(out.status)}`,
    );
  }
}

console.log(failures === 0 ? '\nBOTH DEMO ACCOUNTS WORK' : `\n${String(failures)} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
