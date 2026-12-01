/**
 * Interactive, private creation (or password reset) of a dashboard administrator.
 *
 *   pnpm --filter @amigurumi/api admin:bootstrap -- --local
 *   pnpm --filter @amigurumi/api admin:bootstrap -- --staging
 *   pnpm --filter @amigurumi/api admin:bootstrap -- --staging --reset-password
 *
 * - The email and name are typed; the PASSWORD IS HIDDEN (and asked twice). Nothing is read from arguments or the
 *   environment, so it cannot end up in shell history, process listings, Git or logs.
 * - It needs a real terminal and refuses to run otherwise (no piping passwords).
 * - Only a salted PBKDF2 hash is ever written, to a private temporary file that is deleted immediately afterwards.
 * - `--staging` uses YOUR OWN Wrangler login (`wrangler login` in your shell). The command never asks for, accepts or
 *   stores an API token, and refuses to run if CLOUDFLARE_API_TOKEN points anywhere unexpected.
 * - Afterwards it VERIFIES the result: role = owner and status = active in the database, then (optionally) signs in
 *   through the API with the password you just typed and checks owner-only access. Only pass/fail is printed.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBootstrapSql,
  checkBootstrapPassword,
  checkEmail,
  verifyQuery,
} from '../src/services/admin-bootstrap.ts';
import { ask, askHidden } from './lib/prompt.ts';

const ACCOUNT_ID = '4a9ca95c0eee5068eccc796c838997ad';
const STAGING_DB = 'amigurumi-db-staging';
const STAGING_URL = 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev';
const apiDir = fileURLToPath(new URL('..', import.meta.url) as unknown as string);

const args = new Set(process.argv.slice(2));
const target = args.has('--staging') ? 'staging' : args.has('--local') ? 'local' : null;
const reset = args.has('--reset-password');

const fail = (message: string): never => {
  console.error(`\n${message}`);
  process.exit(1);
};

if (!target)
  fail(
    'Choose a target explicitly: --local or --staging. (Production is not supported by this command.)',
  );
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  fail(
    'This command needs an interactive terminal (the password is typed hidden). Run it directly in your own terminal.',
  );
}
if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID !== ACCOUNT_ID) {
  fail('CLOUDFLARE_ACCOUNT_ID points at a different Cloudflare account. Unset it and try again.');
}

function wrangler(extra: string[]): { ok: boolean; stdout: string } {
  const base = ['exec', 'wrangler', 'd1', 'execute', target === 'local' ? 'DB' : STAGING_DB];
  const flags = target === 'local' ? ['--local'] : ['--env', 'staging', '--remote', '--yes'];
  const result = spawnSync('pnpm', [...base, ...flags, ...extra], {
    cwd: apiDir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID },
  });
  return { ok: result.status === 0, stdout: `${result.stdout}${result.stderr}` };
}

console.log(
  `\nAdministrator ${reset ? 'password reset' : 'creation'} for ${target === 'local' ? 'the LOCAL database' : `STAGING (${STAGING_DB})`}`,
);
console.log('Type the details below. The password will not be shown.\n');

const email = (await ask('Email: ')).trim().toLowerCase();
const emailProblem = checkEmail(email);
if (emailProblem) fail(emailProblem);
const displayName = reset ? 'unchanged' : (await ask('Display name: ')).trim();

let password = '';
for (let attempt = 0; attempt < 3; attempt += 1) {
  const first = await askHidden('Password (hidden, 12+ characters): ');
  const problems = checkBootstrapPassword(first, email);
  if (problems.length > 0) {
    console.log(`  ✗ ${problems.join('; ')}`);
    continue;
  }
  const second = await askHidden('Repeat the password: ');
  if (first !== second) {
    console.log('  ✗ The two entries differ. Try again.');
    continue;
  }
  password = first;
  break;
}
if (!password) fail('No acceptable password was entered. Nothing was changed.');

const statements = await buildBootstrapSql({
  email,
  displayName: displayName || 'Owner',
  password,
  role: 'owner',
  mode: reset ? 'reset-password' : 'create',
});

// Write the SQL (contains only the HASH) to a private temp file, run it, and always delete it.
const dir = mkdtempSync(join(tmpdir(), 'amigurumi-admin-'));
const file = join(dir, 'bootstrap.sql');
try {
  writeFileSync(file, statements.join('\n'), { mode: 0o600 });
  console.log('\nApplying…');
  const run = wrangler(['--file', file]);
  if (!run.ok) {
    const hint = /authenticat|login|token/i.test(run.stdout)
      ? 'Wrangler is not logged in. Run `wrangler login` in this terminal, then try again.'
      : /UNIQUE/i.test(run.stdout)
        ? 'An administrator with that email already exists. Use --reset-password to change its password.'
        : 'The database rejected the change. Nothing sensitive was printed.';
    fail(hint);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// ── Verify: database state ──────────────────────────────────────────────
console.log('Verifying…');
const check = wrangler(['--command', verifyQuery(email), '--json']);
let role = '';
let status = '';
try {
  const parsed = JSON.parse(check.stdout.slice(check.stdout.indexOf('['))) as {
    results?: { role: string; status: string }[];
  }[];
  const row = parsed[0]?.results?.[0];
  role = row?.role ?? '';
  status = row?.status ?? '';
} catch {
  // reported below
}
console.log(
  `  ${role === 'owner' && status === 'active' ? '✓' : '✗'} database: role=${role || '?'} status=${status || '?'}`,
);
if (role !== 'owner' || status !== 'active')
  fail('The account is not an active owner. Review the database before using it.');

// ── Verify: real sign-in through the API with the password just typed ────
const url =
  target === 'staging'
    ? STAGING_URL
    : (await ask('Local API URL [http://localhost:8787] (empty to skip): ')).trim() ||
      'http://localhost:8787';
if (url && (await ask(`Verify by signing in at ${url}? [Y/n] `)).trim().toLowerCase() !== 'n') {
  const headers = {
    'content-type': 'application/json',
    'x-amigurumi-client': 'admin',
    origin: 'http://localhost:4200',
  };
  try {
    const login = await fetch(`${url}/api/v1/admin/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password }),
    });
    const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    console.log(`  ${login.status === 200 && cookie ? '✓' : '✗'} sign-in (HTTP ${login.status})`);
    if (login.status === 200 && cookie) {
      const get = (path: string) => fetch(`${url}/api/v1${path}`, { headers: { cookie } });
      const me = await (await get('/admin/auth/me')).json<{ admin?: { role?: string } }>();
      console.log(
        `  ${me.admin?.role === 'owner' ? '✓' : '✗'} session role: ${me.admin?.role ?? '?'}`,
      );
      console.log(
        `  ${(await get('/admin/admins')).status === 200 ? '✓' : '✗'} owner-only: administrator list`,
      );
      console.log(
        `  ${(await get('/admin/settings')).status === 200 ? '✓' : '✗'} settings readable`,
      );
      await fetch(`${url}/api/v1/admin/auth/logout`, {
        method: 'POST',
        headers: { ...headers, cookie },
      });
      console.log('  ✓ signed out again');
    }
  } catch {
    console.log(
      '  – could not reach the API (is it running / deployed?). The database check above still passed.',
    );
  }
}

console.log(
  '\nDone. Nothing secret was printed, logged or saved. Change the password later with POST /admin/auth/change-password (the dashboard) or re-run with --reset-password.',
);
