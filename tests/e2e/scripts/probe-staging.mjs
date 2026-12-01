// Read-only probe of the staging API: health, catalogue, CORS for the origins and headers the apps really use.
// Usage: node tests/e2e/scripts/probe-staging.mjs [baseUrl]
const base = process.argv[2] ?? 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev';

async function check(label, run) {
  try {
    const result = await run();
    console.log(`ok   ${label}${result ? `: ${result}` : ''}`);
  } catch (error) {
    console.log(`FAIL ${label}: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

await check('GET /health', async () => {
  const r = await fetch(`${base}/health`);
  if (r.status !== 200) throw new Error(String(r.status));
  return await r.text();
});

await check('GET /ready (D1)', async () => {
  const r = await fetch(`${base}/ready`);
  if (r.status !== 200) throw new Error(String(r.status));
  return await r.text();
});

await check('GET /api/v1/patterns', async () => {
  const r = await fetch(`${base}/api/v1/patterns?pageSize=10`);
  const j = await r.json();
  if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(j)}`);
  return `${j.total} published: ${j.items.map((p) => `${p.slug}(${p.locale})`).join(', ')}`;
});

await check('GET /api/v1/home', async () => {
  const r = await fetch(`${base}/api/v1/home`);
  const j = await r.json();
  if (r.status !== 200) throw new Error(`${r.status}`);
  return `featured=${j.featured.length} newest=${j.newest.length} popular=${j.popular.length} categories=${j.categories.length}`;
});

for (const origin of ['http://localhost:8100', 'http://localhost:4200', 'https://evil.example']) {
  await check(`CORS preflight from ${origin}`, async () => {
    const r = await fetch(`${base}/api/v1/me/notes/0197a1f0-0000-7000-8000-000000000001`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'authorization,content-type,x-amigurumi-client',
      },
    });
    const allow = r.headers.get('access-control-allow-origin');
    const methods = r.headers.get('access-control-allow-methods');
    const headers = r.headers.get('access-control-allow-headers');
    const expected = origin !== 'https://evil.example';
    if (expected && allow !== origin) throw new Error(`origin not allowed (got ${String(allow)})`);
    if (!expected && allow) throw new Error(`unexpectedly allowed ${allow}`);
    return expected ? `methods=${methods} headers=${headers}` : 'denied as expected';
  });
}
