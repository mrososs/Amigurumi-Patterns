/**
 * One command to release the current backend to STAGING, safely, from YOUR OWN terminal.
 *
 *   pnpm --filter @amigurumi/api release:staging
 *
 * Authorisation: it uses your own Wrangler login (an OAuth sign-in in your browser; run once). It never asks for, accepts,
 * prints or stores an API token, and it refuses to run if CLOUDFLARE_API_TOKEN is set to anything (log in interactively
 * instead). Secrets it generates are piped straight to Wrangler and never printed.
 *
 * What it does, in order (every step aborts the release on failure; nothing is deployed before the data is safe):
 *   1. Verifies the account (Amigurumi Patterns) and the staging database id.
 *   2. Records a D1 Time Travel bookmark (instant rollback point) and exports a full SQL backup to .backups/ (git-ignored).
 *   3. Validates the migration locally: restores the backup into a scratch database, applies the pending migrations,
 *      and checks that every row count is unchanged and PRAGMA foreign_key_check is clean.
 *   4. Applies the migrations to staging and compares row counts before/after.
 *   5. Creates the PASSWORD_PEPPER secret if it does not exist yet (random, never shown).
 *   6. Deploys through the deployment guard (staging only).
 *   7. Runs the live smoke test (optionally with a test administrator from an env file you name with --admin-env-file).
 * Rollback instructions are printed at the end and saved next to the backup.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reorderDump } from './lib/dump-order.mjs';

const ACCOUNT_ID = '4a9ca95c0eee5068eccc796c838997ad';
const DB_NAME = 'amigurumi-db-staging';
const DB_ID = 'd115dfc8-f646-49c1-a2ad-1f0e87b78e7b';
const STAGING_URL = 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev';

const apiDir = fileURLToPath(new URL('..', import.meta.url));
const wranglerBin = join(apiDir, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const argv = process.argv.slice(2);
// --rehearse: run the data-safety steps (2-4) against the LOCAL database instead of staging; no Cloudflare access at all.
const REHEARSE = argv.includes('--rehearse');
const adminDistArg = argv.includes('--admin-dist') ? argv[argv.indexOf('--admin-dist') + 1] : null;
const ADMIN_URL = 'https://amigurumi-admin-staging.amigurumi-patterns.workers.dev';
const adminEnvFile = argv.includes('--admin-env-file')
  ? argv[argv.indexOf('--admin-env-file') + 1]
  : null;

const say = (message) => console.log(message);
const step = (n, title) => say(`\n[${n}/7] ${title}`);
const fail = (message) => {
  console.error(`\nSTOPPED: ${message}\nNothing after this point was changed.`);
  process.exit(1);
};

function wrangler(args, { input, inherit = false, allowFail = false, cwd = apiDir } = {}) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd,
    encoding: 'utf8',
    input,
    stdio: inherit ? ['inherit', 'inherit', 'inherit'] : ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID },
  });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0 && !allowFail)
    fail(`wrangler ${args.slice(0, 3).join(' ')} failed:\n${out.slice(0, 1500)}`);
  return { ok: result.status === 0, out };
}

function json(out) {
  return JSON.parse(out.slice(out.indexOf('[')));
}

function counts(extra) {
  const tables = json(
    wrangler([
      'd1',
      'execute',
      extra.target,
      ...extra.flags,
      '--json',
      '--command',
      "select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '_cf_%' and name != 'd1_migrations' order by name",
    ]).out,
  )[0].results.map((r) => r.name);
  // D1 limits compound SELECTs to a handful of terms, so count in small batches.
  const result = {};
  for (let i = 0; i < tables.length; i += 4) {
    const sql = tables
      .slice(i, i + 4)
      .map((t) => `select '${t}' as t, count(*) as n from "${t}"`)
      .join(' union all ');
    const rows = json(
      wrangler(['d1', 'execute', extra.target, ...extra.flags, '--json', '--command', sql]).out,
    )[0].results;
    for (const r of rows) result[r.t] = r.n;
  }
  return result;
}

function sameCounts(before, after, label) {
  const bad = Object.entries(before).filter(([t, n]) => after[t] !== n);
  if (bad.length)
    fail(
      `${label}: row counts changed for ${bad.map(([t, n]) => `${t} ${n}→${after[t]}`).join(', ')}`,
    );
}

// ── 0. preconditions ──────────────────────────────────────────────────────
if (!REHEARSE && process.env.CLOUDFLARE_API_TOKEN) {
  fail(
    'CLOUDFLARE_API_TOKEN is set in this shell. Unset it and use `wrangler login` (interactive) instead.',
  );
}
if (!REHEARSE && !process.stdin.isTTY) fail('Run this in your own interactive terminal.');

// ── 1. account and database ──────────────────────────────────────────────
step(1, 'Verify account and staging database');
let who = REHEARSE ? { ok: true, out: ACCOUNT_ID } : wrangler(['whoami'], { allowFail: true });
if (!who.ok || !who.out.includes(ACCOUNT_ID)) {
  say('Not signed in to the Amigurumi Patterns account yet. Opening the Wrangler login (browser)…');
  wrangler(['login'], { inherit: true, allowFail: true });
  who = wrangler(['whoami'], { allowFail: true });
}
if (!who.out.includes(ACCOUNT_ID))
  fail(`The signed-in Cloudflare user cannot see account ${ACCOUNT_ID} (Amigurumi Patterns).`);
const info = REHEARSE ? DB_ID : wrangler(['d1', 'info', DB_NAME, '--env', 'staging', '--json']).out;
if (!info.includes(DB_ID)) fail(`Database id mismatch: ${DB_NAME} is not ${DB_ID}.`);
say(`  ✓ account ${ACCOUNT_ID}, database ${DB_NAME} (${DB_ID})`);

// ── 2. backup ────────────────────────────────────────────────────────────
// --admin-only: redeploy just the dashboard (static build) without touching data or the API Worker.
if (argv.includes('--admin-only')) {
  if (!adminDistArg) fail('--admin-only needs --admin-dist <build directory>.');
  await deployDashboard();
  say('\nDashboard redeployed. The API Worker and the database were not touched.');
  process.exit(0);
}

// --code-only: redeploy just the API Worker (no schema change, so no migration or backup) and re-run the smoke test.
if (argv.includes('--code-only')) {
  const g = spawnSync(process.execPath, [join(apiDir, 'scripts', 'deploy-guard.mjs'), 'staging'], {
    cwd: apiDir,
    stdio: 'inherit',
  });
  if (g.status !== 0) fail('The deployment guard refused the deployment.');
  wrangler(['deploy', '--env', 'staging'], { inherit: true });
  if (adminDistArg) await deployDashboard();
  const smokeOnly = spawnSync(
    process.execPath,
    [join(apiDir, 'scripts', 'smoke-staging.mjs'), STAGING_URL],
    { cwd: apiDir, stdio: 'inherit', env: smokeEnvFrom(adminEnvFile) },
  );
  say(
    '\nAPI Worker redeployed (code only). Roll back with: pnpm --filter @amigurumi/api exec wrangler rollback --env staging',
  );
  process.exit(smokeOnly.status === 0 ? 0 : 1);
}

step(2, 'Record a rollback point and export a backup');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = join(apiDir, '.backups');
mkdirSync(backupDir, { recursive: true });
const dump = join(backupDir, `staging-${stamp}.sql`);
const TARGET = REHEARSE ? 'DB' : DB_NAME;
const TARGET_FLAGS = REHEARSE ? ['--local'] : ['--env', 'staging', '--remote'];
const bookmarkInfo = REHEARSE
  ? '(rehearsal: no bookmark)'
  : wrangler(['d1', 'time-travel', 'info', DB_NAME, '--env', 'staging']).out.trim();
wrangler(['d1', 'export', TARGET, ...TARGET_FLAGS, '--output', dump, '--skip-confirmation']);
writeFileSync(dump.replace('.sql', '.restorable.sql'), reorderDump(readFileSync(dump, 'utf8')));
say(`  ✓ backup: ${dump}`);
say(`  ✓ Time Travel: ${bookmarkInfo.split('\n').slice(-2).join(' ')}`);

const remote = { target: TARGET, flags: TARGET_FLAGS };
const before = counts(remote);
say(
  `  ✓ ${Object.keys(before).length} tables, ${Object.values(before).reduce((a, b) => a + b, 0)} rows recorded`,
);

// ── 3. validate the migration on a scratch copy ──────────────────────────
step(3, 'Validate the migration on a local copy of the backup');
const scratch = mkdtempSync(join(tmpdir(), 'amigurumi-migrate-'));
try {
  const local = { target: 'DB', flags: ['--local', '--persist-to', scratch] };
  wrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--persist-to',
    scratch,
    '--file',
    dump.replace('.sql', '.restorable.sql'),
    '--yes',
  ]);
  wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', scratch], {
    input: 'y\n',
  });
  sameCounts(before, counts(local), 'local migration test');
  const fk = json(
    wrangler([
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      scratch,
      '--json',
      '--command',
      'PRAGMA foreign_key_check',
    ]).out,
  )[0].results;
  if (fk.length) fail(`local migration test: ${fk.length} foreign-key violations`);
  say(
    '  ✓ migration applies cleanly to a copy of your data; counts unchanged; no foreign-key violations',
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

// ── 4. apply to staging ──────────────────────────────────────────────────
step(4, 'Apply pending migrations to staging');
const pending = wrangler(['d1', 'migrations', 'list', TARGET, ...TARGET_FLAGS]).out;
say(pending.split('\n').slice(-8).join('\n'));
wrangler(
  ['d1', 'migrations', 'apply', TARGET, ...TARGET_FLAGS],
  REHEARSE ? { input: 'y\n' } : { inherit: true },
);
sameCounts(before, counts(remote), 'staging after migration');
const fkRemote = json(
  wrangler([
    'd1',
    'execute',
    TARGET,
    ...remote.flags,
    '--json',
    '--command',
    'PRAGMA foreign_key_check',
  ]).out,
)[0].results;
if (fkRemote.length)
  fail(
    `staging has ${fkRemote.length} foreign-key violations after the migration (restore with the bookmark below)`,
  );
say('  ✓ staging migrated; every existing row is still there; no foreign-key violations');

if (REHEARSE) {
  say(
    '\nRehearsal finished: steps 5-7 (secret, deploy, smoke) are skipped. Backup and checks above ran against the LOCAL database.',
  );
  process.exit(0);
}

// ── 5. secrets ───────────────────────────────────────────────────────────
step(5, 'Ensure the PASSWORD_PEPPER secret exists');
const secrets = wrangler(['secret', 'list', '--env', 'staging', '--format', 'json']).out;
if (secrets.includes('"PASSWORD_PEPPER"')) say('  ✓ already set (left unchanged)');
else {
  wrangler(['secret', 'put', 'PASSWORD_PEPPER', '--env', 'staging'], {
    input: `${randomBytes(48).toString('base64url')}\n`,
  });
  say('  ✓ created (random, never displayed)');
}

// ── 6. deploy ────────────────────────────────────────────────────────────
step(6, 'Deploy through the deployment guard');
const guard = spawnSync(
  process.execPath,
  [join(apiDir, 'scripts', 'deploy-guard.mjs'), 'staging'],
  { cwd: apiDir, stdio: 'inherit' },
);
if (guard.status !== 0) fail('The deployment guard refused the deployment.');
wrangler(['deploy', '--env', 'staging'], { inherit: true });

// ── 6b. admin dashboard (optional) ───────────────────────────────────────
if (adminDistArg) await deployDashboard();

async function deployDashboard() {
  say('\n[6b] Deploy the admin dashboard Worker (amigurumi-admin-staging)');
  const dist = resolve(adminDistArg);
  if (!existsSync(join(dist, 'index.html')))
    fail(`${dist} has no index.html: build the dashboard first.`);
  const proxyDir = join(apiDir, '..', '..', 'infrastructure', 'cloudflare', 'admin-proxy');
  const proxyConfig = readFileSync(join(proxyDir, 'wrangler.jsonc'), 'utf8');
  if (
    !proxyConfig.includes(ACCOUNT_ID) ||
    !proxyConfig.includes('"name": "amigurumi-admin-staging"')
  )
    fail(
      'The admin proxy configuration does not point at the Amigurumi account / amigurumi-admin-staging.',
    );
  wrangler(['deploy', '--assets', dist, '--config', join(proxyDir, 'wrangler.jsonc')], {
    inherit: true,
    cwd: proxyDir,
  });
  const home = await fetch(`${ADMIN_URL}/`).catch(() => null);
  const api = await fetch(`${ADMIN_URL}/api/v1/patterns?locale=en`).catch(() => null);
  say(
    `  ${home?.status === 200 ? '✓' : '✗'} dashboard served (HTTP ${home?.status ?? 'unreachable'})`,
  );
  say(
    `  ${api?.status === 200 ? '✓' : '✗'} API reachable through the same origin (HTTP ${api?.status ?? 'unreachable'})`,
  );
}

// ── 7. smoke ─────────────────────────────────────────────────────────────
step(7, 'Live smoke test');
const smoke = spawnSync(
  process.execPath,
  [join(apiDir, 'scripts', 'smoke-staging.mjs'), STAGING_URL],
  { cwd: apiDir, stdio: 'inherit', env: smokeEnvFrom(adminEnvFile) },
);

const rollback = `Rollback for the release of ${stamp}
  Code only:  pnpm --filter @amigurumi/api exec wrangler rollback --env staging
  Data:       wrangler d1 time-travel restore ${DB_NAME} --env staging --bookmark=<bookmark below>
              (destructive; prints the previous bookmark so the restore can itself be undone)
  Backup:     ${dump}
              restore into an EMPTY database with the .restorable.sql variant (rows ordered after the schema)
  Bookmark:   ${bookmarkInfo.replace(/\n/g, ' ')}
Migration 0001 is additive; the previous Worker version keeps working with the migrated schema.
`;
writeFileSync(join(backupDir, `staging-${stamp}.rollback.txt`), rollback);
say(`\n${rollback}`);
say(
  smoke.status === 0
    ? 'RELEASE COMPLETE: smoke test passed.'
    : 'RELEASE DEPLOYED, BUT THE SMOKE TEST REPORTED FAILURES (see above). Consider rolling back.',
);
process.exit(smoke.status === 0 ? 0 : 1);

/** Environment for the smoke test: the optional test administrator is read from the env file you named, never printed. */
function smokeEnvFrom(file) {
  const env = { ...process.env };
  if (file) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0 && line.startsWith('E2E_ADMIN_'))
        env[line.startsWith('E2E_ADMIN_EMAIL') ? 'SMOKE_ADMIN_EMAIL' : 'SMOKE_ADMIN_PASSWORD'] =
          line.slice(i + 1).trim();
    }
  }
  return env;
}
