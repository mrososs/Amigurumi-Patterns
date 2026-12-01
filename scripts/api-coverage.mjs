// Static API coverage evidence: for every contract operation, where it is used.
//   node scripts/api-coverage.mjs            prints a JSON array
// Live-test status is NOT inferred here; it is recorded by hand in docs/integration/API-COVERAGE-MATRIX.md from
// test runs (see E2E-TEST-REPORT.md).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function* walk(dir, filter) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path, filter);
    else if (filter(path)) yield path;
  }
}

const sourceFile = (p) =>
  /\.(ts|vue)$/.test(p) && !/\.test\.ts$/.test(p) && !p.includes(`${sep}testing${sep}`);
const testFile = (p) => /\.test\.ts$/.test(p);

const routesSource = readFileSync(join(root, 'packages/contracts/src/routes.ts'), 'utf8');
const operations = [...routesSource.matchAll(/operationId:\s*'(\w+)'/g)].map((m) => m[1]);

function index(dir, filter, bare = false) {
  const files = [...walk(join(root, dir), filter)].map((p) => [
    relative(root, p).split(sep).join('/'),
    readFileSync(p, 'utf8'),
  ]);
  return (op) =>
    files
      .filter(([, text]) =>
        bare
          ? new RegExp(String.raw`\b${op}\b`).test(text)
          : text.includes(`'${op}'`) || text.includes(`"${op}"`),
      )
      .map(([f]) => f);
}

const mobile = index('apps/mobile/src', sourceFile);
const admin = index('apps/admin/src', sourceFile);
const mockHandlers = index(
  'packages/api-client/src/mock',
  (p) => sourceFile(p) && p.includes(`${sep}handlers${sep}`),
);
const backendSrc = index('apps/api/src', sourceFile, true);
const backendTests = index('apps/api/tests', testFile, true);
const mobileTests = index('apps/mobile/src', testFile);
const adminTests = index('apps/admin/src', testFile);
const e2eSpecs = index('tests/e2e', (p) => /\.(spec|mjs|ts)$/.test(p));

const rows = operations.map((op) => ({
  operationId: op,
  mobileSources: mobile(op).length,
  adminSources: admin(op).length,
  mockHandler: mockHandlers(op).length > 0,
  backendHandler: backendSrc(op).length > 0,
  backendTests: backendTests(op).length,
  mobileUnitTests: mobileTests(op).length,
  adminUnitTests: adminTests(op).length,
  e2eReferences: e2eSpecs(op).length,
}));

console.log(JSON.stringify(rows, null, 2));
