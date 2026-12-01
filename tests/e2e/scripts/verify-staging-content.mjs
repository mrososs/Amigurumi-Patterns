// Read-only, public verification of the REAL content on a staging API: every published pattern is complete and every
// image it references loads. Nothing is written. No credentials are used.
//
//   node scripts/verify-staging-content.mjs [--api https://...] [--json out.json] [--min-patterns 20]
//
// Exit code 0 only when there are no failures. Warnings (for example a short article) do not fail the run.
import { writeFileSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const API =
  arg('api', 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev').replace(/\/$/, '') +
  '/api/v1';
const MIN_PATTERNS = Number(arg('min-patterns', '20'));
const JSON_OUT = arg('json');
const MIN_IMAGE_BYTES = 2_000;
const SYNTHETIC = /\b(lorem|ipsum|placeholder|synthetic|sample|dummy|test pattern|e2e-|sweep)\b/i;

const failures = [];
const warnings = [];
const fail = (where, what) => failures.push({ where, what });
const warn = (where, what) => warnings.push({ where, what });

async function getJson(path) {
  const res = await fetch(`${API}${path}`, {
    headers: { Accept: 'application/json', 'X-Amigurumi-Client': 'mobile' },
  });
  if (!res.ok) throw new Error(`${path} -> ${String(res.status)}`);
  return res.json();
}

async function allPatterns(locale) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const body = await getJson(`/patterns?locale=${locale}&pageSize=50&page=${String(page)}`);
    items.push(...body.items);
    if (!body.hasMore) break;
  }
  return items;
}

const imageChecked = new Map(); // url -> result, so a shared photo is fetched once
async function checkImage(url, where) {
  if (!imageChecked.has(url)) {
    imageChecked.set(
      url,
      (async () => {
        try {
          const res = await fetch(url);
          const type = res.headers.get('content-type') ?? '';
          const bytes = res.ok ? (await res.arrayBuffer()).byteLength : 0;
          return {
            status: res.status,
            type,
            bytes,
            etag: res.headers.get('etag'),
            cache: res.headers.get('cache-control'),
          };
        } catch (error) {
          return { status: 0, type: '', bytes: 0, error: String(error) };
        }
      })(),
    );
  }
  const r = await imageChecked.get(url);
  if (r.status !== 200) fail(where, `image ${url} answered ${String(r.status)}`);
  else if (!r.type.startsWith('image/')) fail(where, `image ${url} has content-type "${r.type}"`);
  else if (r.bytes < MIN_IMAGE_BYTES)
    fail(where, `image ${url} is only ${String(r.bytes)} bytes (placeholder?)`);
  else if (!r.etag) warn(where, `image ${url} has no ETag`);
  return r;
}

/** Bounded concurrency so staging is not hammered. */
async function pool(items, size, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await worker(item);
    }),
  );
}

function walk(node, visit) {
  visit(node);
  for (const child of node.content ?? []) walk(child, visit);
}

const textOf = (node) => {
  let out = '';
  walk(node, (n) => {
    if (typeof n.text === 'string') out += n.text + ' ';
  });
  return out.trim();
};

const report = {
  api: API,
  at: new Date().toISOString(),
  locales: {},
  categories: [],
  home: {},
  patterns: [],
};

const categories = (await getJson('/categories')).items;
const catById = new Map(categories.map((c) => [c.id, c]));
report.categories = categories.map((c) => ({
  slug: c.slug,
  ar: c.name.ar,
  en: c.name.en,
  patterns: c.patternCount,
}));
for (const c of categories)
  if (c.patternCount === 0)
    warn(`category ${c.slug}`, 'has no published pattern (the app hides it)');

const byLocale = {};
for (const locale of ['ar', 'en']) byLocale[locale] = await allPatterns(locale);
const total = byLocale.ar.length + byLocale.en.length;
if (total < MIN_PATTERNS)
  fail(
    'catalogue',
    `only ${String(total)} published patterns, expected at least ${String(MIN_PATTERNS)}`,
  );
for (const locale of ['ar', 'en'])
  if (byLocale[locale].length === 0) fail('catalogue', `no published ${locale} pattern`);

const publishedIds = new Set([...byLocale.ar, ...byLocale.en].map((p) => p.id));

// Search: a word taken from every published title finds that pattern, in both languages (and never an unpublished one)
report.search = { ar: 0, en: 0 };
for (const locale of ['ar', 'en']) {
  for (const p of byLocale[locale].slice(0, 12)) {
    const word = p.title.split(/\s+/).find((w) => /^[\p{L}\p{N}]{4,}$/u.test(w));
    if (!word) continue;
    try {
      const found = await getJson(
        `/patterns/search?q=${encodeURIComponent(word)}&locale=${locale}&pageSize=50`,
      );
      if (!found.items.some((hit) => hit.id === p.id))
        fail(`search ${locale}`, `"${word}" does not find "${p.title}"`);
      else report.search[locale] += 1;
      for (const hit of found.items)
        if (!publishedIds.has(hit.id))
          fail(`search ${locale}`, `"${word}" returned an unpublished pattern`);
    } catch (error) {
      fail(`search ${locale}`, String(error));
    }
  }
}

// Home feed: every section is populated and only references published patterns
const home = await getJson('/home');
for (const section of ['featured', 'newest', 'popular']) {
  const items = home[section] ?? [];
  report.home[section] = items.length;
  if (items.length === 0) fail(`home.${section}`, 'is empty');
  for (const p of items)
    if (!publishedIds.has(p.id))
      fail(`home.${section}`, `lists ${p.slug} which is not in the published catalogue`);
}

async function verifyPattern(summary) {
  const where = `${summary.locale}/${summary.slug}`;
  const rec = {
    id: summary.id,
    slug: summary.slug,
    locale: summary.locale,
    title: summary.title,
    images: 0,
    blocks: 0,
    headings: 0,
    words: 0,
    licence: summary.cover?.licenseStatus ?? null,
  };
  report.patterns.push(rec);
  if (!summary.title || summary.title.trim().length < 3) fail(where, 'title is empty or too short');
  if (SYNTHETIC.test(summary.title) || SYNTHETIC.test(summary.summary ?? ''))
    fail(where, `looks synthetic: "${summary.title}"`);
  if (!summary.summary || summary.summary.trim().length < 20)
    fail(where, 'summary is empty or too short');
  if (!catById.has(summary.categoryId)) fail(where, 'has no valid primary category');
  if (!summary.designer?.name) warn(where, 'has no designer credit');
  if (!summary.cover) fail(where, 'has no cover image');
  else for (const v of summary.cover.variants ?? []) await checkImage(v.url, `${where} cover`);

  let detail;
  try {
    detail = await getJson(`/patterns/${summary.id}`);
  } catch (error) {
    fail(where, `detail failed: ${String(error)}`);
    return;
  }
  const doc = detail.article.content;
  let words = 0;
  walk(doc, (n) => {
    rec.blocks += n.type && n.type !== 'text' ? 1 : 0;
    if (n.type === 'heading') rec.headings += 1;
    if (n.type === 'image') {
      rec.images += 1;
      const ref = detail.media?.[n.attrs.mediaId];
      if (!ref)
        fail(where, `image block ${n.attrs.id} references media missing from the detail response`);
    }
    if (typeof n.text === 'string') words += n.text.split(/\s+/).filter(Boolean).length;
  });
  rec.words = words;
  if (words < 80) fail(where, `article is nearly empty (${String(words)} words)`);
  else if (words < 200) warn(where, `short article (${String(words)} words)`);
  if (rec.headings === 0) warn(where, 'article has no headings (no contents list)');
  if (rec.images === 0) warn(where, 'article has no inline photographs');
  if (/<\/?(p|div|span|br|img|table)\b/i.test(textOf(doc)))
    fail(where, 'article text contains raw HTML tags');
  // formatting characters from the source (Markdown or HTML entities) that survived the import as visible text
  const markup =
    textOf(doc).match(/\*\*|__|(?:^|\s)#{1,6}\s|&(?:nbsp|amp|lt|gt|quot);|\]\(https?:/g) ?? [];
  rec.markupLeftovers = markup.length;
  if (markup.length > 0)
    fail(
      where,
      `article text has ${String(markup.length)} leftover markup marker(s), first: "${markup[0]?.trim() ?? ''}"`,
    );
  if (/[�]/.test(textOf(doc)))
    fail(where, 'article text contains replacement characters (encoding damage)');
  for (const ref of Object.values(detail.media ?? {}))
    for (const v of ref.variants ?? []) await checkImage(v.url, `${where} article image`);
  const scriptLocale = /[؀-ۿ]/.test(summary.title) ? 'ar' : 'en';
  if (scriptLocale !== summary.locale)
    warn(where, `title script looks ${scriptLocale} but the pattern is ${summary.locale}`);
}

await pool([...byLocale.ar, ...byLocale.en], 4, verifyPattern);

for (const locale of ['ar', 'en']) {
  const rows = report.patterns.filter((p) => p.locale === locale);
  report.locales[locale] = {
    published: rows.length,
    images: rows.reduce((n, p) => n + p.images, 0),
    medianWords: rows.map((p) => p.words).sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0,
  };
}
report.imagesChecked = imageChecked.size;
report.failures = failures;
report.warnings = warnings;

console.log(`API ${API}`);
console.log(
  `published: ${String(total)} (ar ${String(byLocale.ar.length)}, en ${String(byLocale.en.length)}), distinct images fetched: ${String(imageChecked.size)}`,
);
console.log(
  `home: featured ${String(report.home.featured)}, newest ${String(report.home.newest)}, popular ${String(report.home.popular)}`,
);
console.log(
  'categories:',
  report.categories.map((c) => `${c.en} ${String(c.patterns)}`).join(', '),
);
const licences = {};
for (const p of report.patterns) licences[p.licence] = (licences[p.licence] ?? 0) + 1;
console.log('cover licence status:', JSON.stringify(licences));
for (const w of warnings) console.log(`warn ${w.where}: ${w.what}`);
for (const f of failures) console.log(`FAIL ${f.where}: ${f.what}`);
console.log(
  failures.length === 0 ? '\nCONTENT CHECK PASSED' : `\n${String(failures.length)} FAILURE(S)`,
);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
