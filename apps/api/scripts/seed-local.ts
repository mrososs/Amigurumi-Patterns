/**
 * Seeds the LOCAL D1 database (the same persisted state `wrangler dev` uses) with synthetic data.
 *   pnpm --filter @amigurumi/api db:migrate:local
 *   pnpm --filter @amigurumi/api db:seed:local
 * Refuses to run against anything but local state: it uses wrangler's local platform proxy, never a remote binding.
 */
import { getPlatformProxy } from 'wrangler';
import { createDb } from '../src/db/client.ts';
import { SYNTHETIC_ADMIN_PASSWORD, seedSynthetic } from '../src/seed/synthetic.ts';

const proxy = await getPlatformProxy<{ DB: D1Database }>({
  configPath: new URL('../wrangler.jsonc', import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1',
  ),
  persist: true, // default local persistence directory, shared with `wrangler dev`
});

try {
  const existing = await proxy.env.DB.prepare('select count(*) as n from admin_users').first<{
    n: number;
  }>();
  if ((existing?.n ?? 0) > 0) {
    console.log(
      'Local database already contains data. Nothing to do. (Delete apps/api/.wrangler to start over.)',
    );
  } else {
    await seedSynthetic(createDb(proxy.env.DB));
    console.log('Seeded synthetic catalogue and administrators.');
    console.log(
      `Local-only admin logins: owner@example.test / editor@example.test / analyst@example.test`,
    );
    console.log(`Password (synthetic, local only): ${SYNTHETIC_ADMIN_PASSWORD}`);
  }
} finally {
  await proxy.dispose();
}
