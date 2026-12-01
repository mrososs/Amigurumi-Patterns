import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';

// Runs before every test file: brings the in-memory D1 to the committed migration state.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Every test starts from an empty database and an empty bucket, so tests cannot depend on each other.
beforeEach(async () => {
  const tables = (
    await env.DB.prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' and name != 'd1_migrations'",
    ).all<{ name: string }>()
  ).results.map((t) => t.name);
  await env.DB.batch([
    env.DB.prepare('pragma defer_foreign_keys = on'),
    ...tables.map((name) => env.DB.prepare(`delete from "${name}"`)),
  ]);
  if (env.MEDIA) {
    const listed = await env.MEDIA.list();
    for (const o of listed.objects) await env.MEDIA.delete(o.key);
  }
});
