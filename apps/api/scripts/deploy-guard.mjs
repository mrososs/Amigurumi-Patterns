// Refuses deployments that could touch the wrong account or environment.
// Usage: node scripts/deploy-guard.mjs [staging]
// Run automatically by `pnpm deploy:staging`. There is intentionally no production deploy script.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const AMIGURUMI_ACCOUNT_ID = '4a9ca95c0eee5068eccc796c838997ad';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const target = process.argv[2] ?? '';
const fail = (message) => {
  console.error(`deploy-guard: ${message}`);
  process.exit(1);
};

if (target !== 'staging') {
  fail(
    'only "staging" can be deployed from this repository. Production is a template and needs an explicit, approved task.',
  );
}

// JSONC: drop full-line // comments and trailing commas (Prettier adds them), then parse as JSON.
const raw = readFileSync(fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)), 'utf8');
const config = JSON.parse(
  raw
    .split('\n')
    .map((line) => (line.trim().startsWith('//') ? '' : line))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1'),
);

if (config.account_id !== AMIGURUMI_ACCOUNT_ID) {
  fail(
    `wrangler.jsonc account_id is not the Amigurumi Patterns account (${AMIGURUMI_ACCOUNT_ID}).`,
  );
}
if (
  process.env.CLOUDFLARE_ACCOUNT_ID &&
  process.env.CLOUDFLARE_ACCOUNT_ID !== AMIGURUMI_ACCOUNT_ID
) {
  fail('CLOUDFLARE_ACCOUNT_ID in the environment points at a different account. Unset it.');
}

const env = config.env?.[target];
if (!env) fail(`no env.${target} block in wrangler.jsonc.`);
if (env.name !== 'amigurumi-api-staging') fail(`unexpected worker name ${env.name}.`);
if (env.vars?.ENVIRONMENT !== 'staging') fail('env.staging.vars.ENVIRONMENT must be "staging".');

const db = env.d1_databases?.find((d) => d.binding === 'DB');
if (!db || db.database_name !== 'amigurumi-db-staging')
  fail('staging must bind amigurumi-db-staging.');
if (!UUID.test(db.database_id))
  fail('staging database_id is still a placeholder. Create the database and record its id first.');
if (db.database_id === config.d1_databases?.[0]?.database_id)
  fail('staging shares a database id with local.');

for (const bucket of env.r2_buckets ?? []) {
  if (bucket.bucket_name !== 'amigurumi-media-staging')
    fail(`staging may only bind amigurumi-media-staging, not ${bucket.bucket_name}.`);
}

const prod = config.env?.production?.d1_databases?.[0]?.database_id;
if (prod && prod === db.database_id) fail('staging points at the production database.');

console.log(
  `deploy-guard: OK (account ${AMIGURUMI_ACCOUNT_ID}, env ${target}, db ${db.database_id}).`,
);
