/**
 * Creates the SQL to add ONE administrator with a password only you know. Nothing is sent anywhere.
 *
 *   pnpm --filter @amigurumi/api tsx scripts/create-admin-sql.ts you@example.com "Your Name" owner
 *   (the password is read from the ADMIN_PASSWORD environment variable, never from the command line)
 *
 * Then run the printed statement against the staging database with your own Cloudflare login:
 *   wrangler d1 execute amigurumi-db-staging --env staging --remote --command "<printed SQL>"
 */
import { createPasswordHasher } from '../src/security/password.ts';
import { nowIso, uuidv7 } from '../src/utils/ids.ts';

const [email, displayName, role = 'owner'] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD;
if (!email || !displayName || !password || password.length < 12) {
  console.error(
    'Usage: ADMIN_PASSWORD=<12+ chars> tsx scripts/create-admin-sql.ts <email> "<name>" [owner|editor|analyst]',
  );
  process.exit(1);
}
if (!['owner', 'editor', 'analyst'].includes(role)) {
  console.error('role must be owner, editor or analyst');
  process.exit(1);
}

const hash = await createPasswordHasher(100_000).hash(password);
const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
console.log(
  `INSERT INTO admin_users (id, email, password_hash, display_name, role, status, created_at) VALUES (${q(uuidv7())}, ${q(email.toLowerCase())}, ${q(hash)}, ${q(displayName)}, ${q(role)}, 'active', ${q(nowIso())});`,
);
