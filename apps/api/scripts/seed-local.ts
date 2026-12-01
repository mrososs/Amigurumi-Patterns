/**
 * Seeds the LOCAL D1 database (the same persisted state `wrangler dev` uses) with synthetic data.
 *   pnpm --filter @amigurumi/api db:migrate:local
 *   pnpm --filter @amigurumi/api db:seed:local
 * Refuses to run against anything but local state: it uses wrangler's local platform proxy, never a remote binding.
 */
import { getPlatformProxy } from 'wrangler';
import { createDb } from '../src/db/client.ts';
import { IDS, SYNTHETIC_ADMIN_PASSWORD, seedSynthetic } from '../src/seed/synthetic.ts';
import { syntheticPng } from './lib/synthetic-png.ts';

const proxy = await getPlatformProxy<{ DB: D1Database; MEDIA: R2Bucket }>({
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
    // Real (synthetic) image files for the seeded media rows, so cover URLs return an image instead of 404.
    for (const [id, key, colour] of [
      [IDS.mediaCover, 'media/test/cover.png', [214, 140, 160]],
      [IDS.mediaDraft, 'media/test/draft.png', [120, 160, 200]],
    ] as const) {
      const png = syntheticPng(960, 1200, [...colour]);
      await proxy.env.MEDIA.put(key, png, { httpMetadata: { contentType: 'image/png' } });
      await proxy.env.DB.prepare('update media_assets set bytes = ? where id = ?')
        .bind(png.byteLength, id)
        .run();
    }
    console.log('Wrote 2 synthetic cover images to the local R2 bucket.');
    console.log(
      `Local-only admin logins: owner@example.test / editor@example.test / analyst@example.test`,
    );
    console.log(`Password (synthetic, local only): ${SYNTHETIC_ADMIN_PASSWORD}`);
  }
} finally {
  await proxy.dispose();
}
