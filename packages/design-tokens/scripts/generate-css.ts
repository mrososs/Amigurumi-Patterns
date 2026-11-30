/**
 *   pnpm --filter @amigurumi/design-tokens generate        write src/tokens.css
 *   pnpm --filter @amigurumi/design-tokens generate --check fail when it is stale
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildTokensCss } from '../src/css.ts';

const target = resolve(import.meta.dirname, '../src/tokens.css');
const css = buildTokensCss();

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // missing counts as stale
  }
  if (current !== css) {
    console.error('tokens.css is stale. Run `pnpm --filter @amigurumi/design-tokens generate`.');
    process.exit(1);
  }
  console.log('tokens.css is up to date.');
} else {
  writeFileSync(target, css, 'utf8');
  console.log(`Wrote ${target}`);
}
