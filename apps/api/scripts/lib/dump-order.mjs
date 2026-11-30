/**
 * Makes a `wrangler d1 export` file restorable into an EMPTY database.
 *
 * Finding from the backup drill: the export lists tables alphabetically, each followed by its rows, so `accounts` rows are
 * inserted before the `users` table exists. SQLite then fails with "no such table: main.users" even though the dump starts
 * with `PRAGMA defer_foreign_keys=TRUE`. Putting every schema statement first and every INSERT after fixes it, with the
 * original relative order preserved inside each group.
 *
 *   node scripts/lib/dump-order.mjs backup.sql backup.restorable.sql
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STARTS = /^(PRAGMA|CREATE|INSERT|DROP|DELETE|ALTER|COMMIT|BEGIN)\b/i;

export function reorderDump(text) {
  const statements = [];
  for (const line of text.split('\n')) {
    if (STARTS.test(line) || statements.length === 0) statements.push(line);
    else statements[statements.length - 1] += `\n${line}`;
  }
  const kind = (s) => (/^PRAGMA/i.test(s) ? 0 : /^INSERT/i.test(s) ? 2 : 1);
  return [...statements]
    .map((s, i) => ({ s, i, k: kind(s) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map(({ s }) => s)
    .join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) {
    console.error('usage: node scripts/lib/dump-order.mjs <export.sql> <restorable.sql>');
    process.exit(2);
  }
  writeFileSync(output, reorderDump(readFileSync(input, 'utf8')));
  console.log(`Wrote ${output}`);
}
