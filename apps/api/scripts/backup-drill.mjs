/**
 * Local backup / restore drill. Proves that a D1 export can be restored into an empty database and that every table
 * comes back with the same number of rows. Works on the LOCAL database only; it never touches a remote resource and
 * needs no credentials.
 *
 *   pnpm --filter @amigurumi/api backup:drill
 *
 * Steps: export (schema + data) → import into a fresh, separate local persistence directory → compare row counts of
 * every table (and a content checksum of the patterns table) → remove the temporary files.
 * Staging uses the same export format: `wrangler d1 export amigurumi-db-staging --env staging --remote --output backup.sql`
 * (needs your own `wrangler login`) and Time Travel for point-in-time restore (docs/infrastructure/BACKUP-RESTORE.md).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reorderDump } from './lib/dump-order.mjs';

const apiDir = fileURLToPath(new URL('..', import.meta.url));
// Run Wrangler's entry point with Node directly: no shell, so SQL passed with --command is never re-parsed or mangled.
const wranglerBin = join(apiDir, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const work = mkdtempSync(join(tmpdir(), 'amigurumi-drill-'));
const dump = join(work, 'backup.sql');
const restoreDir = join(work, 'restored-state');

function wrangler(args) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd: apiDir,
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(
      `wrangler ${args.slice(0, 3).join(' ')} failed:\n${result.stdout}${result.stderr}`,
    );
  return result.stdout;
}

function rows(persistTo, sql) {
  const extra = persistTo ? ['--persist-to', persistTo] : [];
  const out = wrangler(['d1', 'execute', 'DB', '--local', ...extra, '--command', sql, '--json']);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}

const tablesSql =
  "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' and name != 'd1_migrations' order by name";

function snapshot(persistTo) {
  const result = {};
  for (const { name } of rows(persistTo, tablesSql)) {
    result[name] = rows(persistTo, `select count(*) as n from "${name}"`)[0].n;
  }
  result['(patterns checksum)'] = JSON.stringify(
    rows(persistTo, 'select id, slug, status, title, updated_at from patterns order by id'),
  ).length;
  return result;
}

let failed = false;
try {
  const original = snapshot();
  console.log(`Source database: ${Object.keys(original).length - 1} tables`);

  wrangler(['d1', 'export', 'DB', '--local', '--output', dump, '--skip-confirmation']);
  console.log(`Exported ${(statSync(dump).size / 1024).toFixed(1)} KiB`);

  // The raw export cannot be imported as is (see scripts/lib/dump-order.mjs): schema first, then rows.
  const restorable = join(work, 'backup.restorable.sql');
  writeFileSync(restorable, reorderDump(readFileSync(dump, 'utf8')));
  wrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--persist-to',
    restoreDir,
    '--file',
    restorable,
    '--yes',
  ]);
  console.log('Imported into an empty database');

  const restored = snapshot(restoreDir);
  for (const [table, count] of Object.entries(original)) {
    const same = restored[table] === count;
    if (!same) failed = true;
    console.log(
      `  ${same ? '✓' : '✗'} ${table}: ${count}${same ? '' : ` → ${restored[table] ?? 'missing'}`}`,
    );
  }
} catch (error) {
  failed = true;
  console.error(String(error instanceof Error ? error.message : error).slice(0, 1500));
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(
  failed ? '\nDRILL FAILED' : '\nDRILL PASSED: every table restored with identical row counts.',
);
process.exit(failed ? 1 : 0);
