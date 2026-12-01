/**
 * Persistent DEMO accounts for the client demonstration (separate from the temporary automated-test account).
 *
 *   node scripts/demo-accounts.mjs owner     generate a demo OWNER login, write it to the private credentials file and
 *                                            print the SQL (a salted hash only) that creates it. Apply that SQL to staging
 *                                            with your own wrangler login or an authorised connector.
 *   node scripts/demo-accounts.mjs reader    register the demo READER through the public API (staging) and save its login.
 *
 * The passwords are random (never typed, printed or placed in arguments/environment). They are written ONLY to
 * apps/api/.demo-credentials/demo-accounts.txt, which is git-ignored and restricted to the current Windows user.
 * Re-running a mode refuses to overwrite an existing entry.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBootstrapSql } from '../src/services/admin-bootstrap.ts';

const apiDir = fileURLToPath(new URL('..', import.meta.url));
const dir = join(apiDir, '.demo-credentials');
const file = join(dir, 'demo-accounts.txt');
const API = 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev';
const mode = process.argv[2];

mkdirSync(dir, { recursive: true });
const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
const password = () => `${randomBytes(18).toString('base64url')}-Z9`;

function save(lines) {
  appendFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  // POSIX modes are ignored on Windows: restrict the ACL to the current user.
  if (process.platform === 'win32')
    spawnSync('icacls', [dir, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:(OI)(CI)F`], {
      stdio: 'ignore',
    });
}

if (mode === 'owner') {
  if (existing.includes('DEMO_OWNER_EMAIL'))
    throw new Error('A demo owner is already recorded; not overwriting.');
  const email = `demo-owner-${randomBytes(3).toString('hex')}@example.test`;
  const pw = password();
  const statements = await buildBootstrapSql({
    email,
    displayName: 'Demo Owner',
    password: pw,
    role: 'owner',
  });
  save([`DEMO_OWNER_EMAIL=${email}`, `DEMO_OWNER_PASSWORD=${pw}`]);
  console.log(`Saved the demo owner login to ${file}`);
  console.log(statements.join('\n'));
} else if (mode === 'reader') {
  if (existing.includes('DEMO_READER_EMAIL'))
    throw new Error('A demo reader is already recorded; not overwriting.');
  const email = `demo-reader-${randomBytes(3).toString('hex')}@example.test`;
  const pw = password();
  const res = await fetch(`${API}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password: pw,
      displayName: 'Demo Reader',
      locale: 'ar',
      acceptedTerms: true,
    }),
  });
  if (res.status !== 201) throw new Error(`Registration failed (HTTP ${res.status})`);
  save([`DEMO_READER_EMAIL=${email}`, `DEMO_READER_PASSWORD=${pw}`]);
  console.log(`Registered the demo reader; login saved to ${file}`);
} else {
  console.error('usage: node scripts/demo-accounts.mjs owner|reader');
  process.exit(2);
}
