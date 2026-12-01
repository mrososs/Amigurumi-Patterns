/**
 * Reusable Blogger importer for the client's two blogs (arabamigurumi.com, amigurumiworld.org).
 *
 *   node scripts/blogger-import.mjs                       DRY RUN (default): fetch (public feeds), convert, screen rights,
 *                                                         validate every article, detect duplicates; writes a local report. Changes nothing.
 *   node scripts/blogger-import.mjs --apply --env-file F  import into STAGING through the admin API (F = file with an owner login)
 *   node scripts/blogger-import.mjs --apply --remove-synthetic ...   also delete the old synthetic test content afterwards
 *
 * Options: --limit N (publishable posts per site, default 13)  --drafts N (rights-unresolved drafts per site, default 2)
 *          --hold <url|slug> (repeatable: import as draft)  --refresh (re-download the feeds)  --api <url>
 *
 * Safety and privacy:
 *  - Read-only against the blogs (public Blogger feeds). The blogs are never modified.
 *  - All downloaded content stays in apps/api/.import-cache/ (git-ignored). Nothing from the blogs is committed.
 *  - Rights: see rights.mjs. Third-party credits, paid signals and incomplete posts are excluded; trademarked characters
 *    become DRAFTS; everything else is published only in staging, with licence `pending-confirmation`.
 *  - Duplicates (same slug, same normalised title, or already in the import manifest) are skipped, so re-running is safe.
 *  - Credentials come from an env file you name (never from arguments), are sent only to the API and never printed.
 *  - It refuses any API origin other than the Amigurumi staging Worker.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArticleDocumentSchema } from '../../../packages/article-schema/src/document.ts';
import { blocksToArticle, htmlToBlocks, plainText } from './blogger-import/convert.mjs';
import {
  CATEGORIES,
  FALLBACK_CATEGORY,
  assessRights,
  categoryFor,
  tagDefinition,
  tagsFor,
} from './blogger-import/rights.mjs';

const apiDir = fileURLToPath(new URL('..', import.meta.url));
const cache = join(apiDir, '.import-cache');
mkdirSync(cache, { recursive: true });

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const many = (name) => argv.flatMap((a, i) => (a === name ? [argv[i + 1]] : []));

const APPLY = flag('--apply');
const LIMIT = Number(option('--limit', '13'));
// The admin upload endpoints are rate limited (60 uploads/hour per address, x5 on staging). Keep a representative,
// evenly spaced subset of each article's photographs so a whole import fits the budget; the limit itself is never changed.
const MAX_PHOTOS = Number(option('--max-photos', '14'));
const DRAFTS = Number(option('--drafts', '2'));
const HOLD = new Set(many('--hold').map((h) => h.toLowerCase()));
// --local targets a Worker running on this machine (wrangler dev) for rehearsals and for reproducing problems.
const LOCAL = flag('--local');
const API = (
  option(
    '--api',
    LOCAL
      ? 'http://127.0.0.1:8787'
      : 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev',
  ) ?? ''
).replace(/\/$/, '');
const ADMIN_ORIGIN = LOCAL
  ? 'http://localhost:4200'
  : 'https://amigurumi-admin-staging.amigurumi-patterns.workers.dev';
const SITES = [
  {
    host: 'www.arabamigurumi.com',
    locale: 'ar',
    name: 'ArabAmigurumi',
    url: 'https://www.arabamigurumi.com/',
  },
  {
    host: 'www.amigurumiworld.org',
    locale: 'en',
    name: 'Amigurumi World',
    url: 'https://www.amigurumiworld.org/',
  },
];

const apiAllowed = LOCAL
  ? /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API)
  : /^https:\/\/amigurumi-api-staging\.[a-z0-9-]+\.workers\.dev$/.test(API);
if (!apiAllowed) {
  console.error(
    'Refusing to run: --api must be the Amigurumi staging Worker (https://amigurumi-api-staging.<subdomain>.workers.dev).',
  );
  process.exit(2);
}

// ── 1. posts (public Blogger feeds, cached locally) ───────────────────────
async function loadFeed(site) {
  const file = join(cache, `${site.host}.feed.json`);
  if (existsSync(file) && !flag('--refresh')) return JSON.parse(readFileSync(file, 'utf8'));
  const entries = [];
  for (let start = 1; ; start += 150) {
    const res = await fetch(
      `https://${site.host}/feeds/posts/default?alt=json&max-results=150&start-index=${start}`,
    );
    if (!res.ok) throw new Error(`${site.host} feed answered ${res.status}`);
    const batch = (await res.json()).feed.entry ?? [];
    entries.push(...batch);
    if (batch.length < 150) break;
  }
  writeFileSync(file, JSON.stringify(entries));
  return entries;
}

/** Evenly spaced subset that always keeps the first (cover) and last photograph. */
function samplePhotos(list, max) {
  if (list.length <= max) return list;
  const picked = new Set();
  for (let i = 0; i < max; i += 1) picked.add(Math.round((i * (list.length - 1)) / (max - 1)));
  return [...picked].sort((a, b) => a - b).map((i) => list[i]);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs a request and waits out HTTP 429 (Retry-After) instead of failing; other statuses are returned as they are. */
async function withRateLimit(send) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await send();
    if (res.status !== 429 || attempt >= 8) return res;
    const wait = Math.min(Math.max(Number(res.headers.get('retry-after')) || 60, 5), 3700);
    console.log(`  … rate limited by the API, waiting ${wait}s`);
    await sleep(wait * 1000 + 500);
  }
}

const slugOf = (url, title) => {
  const last = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '').replace(
    /\.html$/i,
    '',
  );
  const slug = last
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  const fromTitle = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '');
  if (!slug || /^blog-post/.test(slug) || slug.length < 6)
    return fromTitle || `post-${createHash('sha1').update(url).digest('hex').slice(0, 10)}`;
  return slug;
};
const usedSlugs = new Set();
/** Unique across both blogs: a repeated slug gets a short hash of its URL (stable between runs). */
const uniqueSlug = (slug, url) => {
  let candidate = slug;
  if (usedSlugs.has(candidate))
    candidate = `${slug.slice(0, 110)}-${createHash('sha1').update(url).digest('hex').slice(0, 6)}`;
  usedSlugs.add(candidate);
  return candidate;
};
const normTitle = (t) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function plan(site, entry) {
  const url = entry.link.find((l) => l.rel === 'alternate')?.href ?? '';
  const title = (entry.title?.$t ?? '').trim();
  const html = entry.content?.$t ?? '';
  const labels = (entry.category ?? []).map((c) => c.term);
  const { blocks, images: allImages } = htmlToBlocks(html, { title });
  const images = samplePhotos([...new Set(allImages)], MAX_PHOTOS);
  const text = plainText(blocks);
  const rights = assessRights({ title, text, imageCount: images.length, locale: site.locale });
  const slug = uniqueSlug(slugOf(url, title), url);
  const held = HOLD.has(url.toLowerCase()) || HOLD.has(slug);
  const category = categoryFor(labels);
  const firstPara = blocks.find(
    (b) => b.type === 'paragraph' && b.content.map((n) => n.text).join('').length >= 40,
  );
  let summary = firstPara ? firstPara.content.map((n) => n.text ?? '').join('') : title;
  if (summary.length > 400) summary = `${summary.slice(0, 397).replace(/\s+\S*$/, '')}…`;
  return {
    site,
    url,
    title: title.slice(0, 160),
    slug,
    labels,
    blocks,
    images,
    allImages: [...new Set(allImages)],
    text,
    summary,
    published: entry.published?.$t ?? '',
    category,
    tags: tagsFor(labels, category, title),
    status: held && rights.status === 'publish' ? 'draft' : rights.status,
    reasons: held ? [...rights.reasons, 'held by --hold'] : rights.reasons,
    difficulty: text.length < 4000 ? 'easy' : text.length < 9000 ? 'intermediate' : 'advanced',
    score: Math.min(images.length, 20) + Math.min(text.length / 1000, 20),
  };
}

// ── 2. dry run: plan, validate, report ───────────────────────────────────
const manifestFile = join(cache, LOCAL ? 'imported.local.json' : 'imported.json');
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};
const all = [];
for (const site of SITES) for (const entry of await loadFeed(site)) all.push(plan(site, entry));

// Validate every article against the real schema (placeholder media ids stand in for uploads).
const fakeId = (url) =>
  `${createHash('sha1').update(url).digest('hex').slice(0, 8)}-0000-7000-8000-${createHash('sha1').update(url).digest('hex').slice(8, 20)}`;
for (const p of all) {
  try {
    const ids = new Map(p.images.map((u) => [u, fakeId(u)]));
    ArticleDocumentSchema.parse(
      blocksToArticle(p.blocks, { seed: p.slug, imageIds: ids, fallbackAlt: p.title }),
    );
    p.valid = true;
  } catch (error) {
    p.valid = false;
    p.status = 'exclude';
    p.reasons.push(`article failed validation: ${String(error).slice(0, 120)}`);
  }
}

const chosen = [];
for (const site of SITES) {
  const mine = all.filter((p) => p.site === site && !manifest[p.url]);
  const pub = mine
    .filter((p) => p.status === 'publish')
    .sort((a, b) => b.score - a.score || b.published.localeCompare(a.published))
    .slice(0, LIMIT);
  const dr = mine
    .filter((p) => p.status === 'draft')
    .sort((a, b) => b.score - a.score)
    .slice(0, DRAFTS);
  chosen.push(...pub, ...dr);
}

const count = (list, status) => list.filter((p) => p.status === status).length;
console.log(`\nBlogger import: ${APPLY ? 'APPLY' : 'DRY RUN'} against ${API}`);
for (const site of SITES) {
  const mine = all.filter((p) => p.site === site);
  console.log(
    `  ${site.host}: ${mine.length} posts → publish ${count(mine, 'publish')}, draft ${count(mine, 'draft')}, excluded ${count(mine, 'exclude')}; selected ${chosen.filter((p) => p.site === site).length}`,
  );
}
console.log(
  `  selected in total: ${chosen.length} (${count(chosen, 'publish')} to publish, ${count(chosen, 'draft')} drafts), ${chosen.reduce((n, p) => n + p.images.length, 0)} photographs`,
);
const reasonsSummary = {};
for (const p of all.filter((x) => x.status !== 'publish'))
  for (const r of p.reasons)
    reasonsSummary[r.split(':')[0]] = (reasonsSummary[r.split(':')[0]] ?? 0) + 1;
console.log('  not published because:', JSON.stringify(reasonsSummary));

const esc = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
writeFileSync(
  join(cache, 'report.html'),
  `<meta charset="utf-8"><title>Import report</title><style>body{font:14px sans-serif}td,th{border:1px solid #ccc;padding:4px}img{height:90px}</style><h1>Import report (local, private)</h1><table><tr><th>cover</th><th>post</th><th>lang</th><th>status</th><th>category</th><th>photos</th><th>reasons</th></tr>${all
    .map(
      (p) =>
        `<tr><td>${p.images[0] ? `<img src="${esc(p.images[0])}">` : ''}</td><td><a href="${esc(p.url)}">${esc(p.title)}</a></td><td>${p.site.locale}</td><td><b>${p.status}</b>${chosen.includes(p) ? ' ✓ selected' : ''}</td><td>${p.category.key}</td><td>${p.images.length}</td><td>${esc(p.reasons.join('; '))}</td></tr>`,
    )
    .join('')}</table>`,
);
writeFileSync(
  join(cache, 'report.json'),
  JSON.stringify(
    all.map((p) => ({
      url: p.url,
      title: p.title,
      slug: p.slug,
      locale: p.site.locale,
      status: p.status,
      reasons: p.reasons,
      category: p.category.key,
      tags: p.tags,
      photos: p.images.length,
      difficulty: p.difficulty,
      valid: p.valid,
    })),
    null,
    2,
  ),
);
console.log(
  `  report: ${join(cache, 'report.html')} (open it to look at every cover and spot watermarks before publishing)`,
);

if (!APPLY) {
  console.log('\nDry run only. Nothing was changed. Add --apply --env-file <file> to import.');
  process.exit(0);
}

// ── 3. apply ─────────────────────────────────────────────────────────────
const envFile = option('--env-file');
if (!envFile) {
  console.error('--apply needs --env-file <file with E2E_ADMIN_/DEMO_OWNER_ EMAIL and PASSWORD>');
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const loginEmail = env.DEMO_OWNER_EMAIL ?? env.E2E_ADMIN_EMAIL;
const loginPassword = env.DEMO_OWNER_PASSWORD ?? env.E2E_ADMIN_PASSWORD;
if (!loginEmail || !loginPassword) {
  console.error('The env file has no owner email/password.');
  process.exit(2);
}

let cookie = '';
async function api(path, { method = 'GET', json, raw, headers = {}, expect } = {}) {
  const h = { 'x-amigurumi-client': 'admin', origin: ADMIN_ORIGIN, ...headers };
  if (cookie) h.cookie = cookie;
  if (json !== undefined) h['content-type'] = 'application/json';
  const res = await withRateLimit(() =>
    fetch(path.startsWith('http') ? path : `${API}/api/v1${path}`, {
      method,
      headers: h,
      body: raw ?? (json === undefined ? undefined : JSON.stringify(json)),
    }),
  );
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (expect && !expect.includes(res.status))
    throw new Error(
      `${method} ${path} → ${res.status} ${JSON.stringify(body?.error ?? body).slice(0, 200)}`,
    );
  return { status: res.status, body, headers: res.headers };
}

const login = await api('/admin/auth/login', {
  method: 'POST',
  json: { email: loginEmail, password: loginPassword },
});
cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
if (login.status !== 200 || !cookie) {
  console.error(`Login failed (HTTP ${login.status}).`);
  process.exit(1);
}
console.log('\n  ✓ signed in as an administrator');

// existing content (duplicate detection against the live database)
const existing = [];
for (let page = 1; ; page += 1) {
  const r = await api(`/admin/patterns?page=${page}&pageSize=100`, { expect: [200] });
  existing.push(...r.body.items);
  if (!r.body.hasMore) break;
}
const existingSlugs = new Set(existing.map((p) => p.slug));
const existingSources = new Map(
  existing.flatMap((p) => (p.credits ?? []).filter((c) => c.url).map((c) => [c.url, p.id])),
);
const existingTitles = new Set(existing.map((p) => normTitle(p.title)));

// taxonomy
const cats = (await api('/admin/categories', { expect: [200, 404] })).body;
const catList = Array.isArray(cats?.items)
  ? cats.items
  : (await api('/categories', { expect: [200] })).body.items;
const tagList = (await api('/tags', { expect: [200] })).body.items;
const catBySlug = new Map(catList.map((c) => [c.slug, c.id]));
const tagBySlug = new Map(tagList.map((t) => [t.slug, t.id]));
async function ensureCategory(c) {
  if (catBySlug.has(c.key)) return catBySlug.get(c.key);
  const r = await api('/admin/categories', {
    method: 'POST',
    json: {
      slug: c.key,
      name: { ar: c.ar, en: c.en },
      description: null,
      coverMediaId: null,
      sortOrder: CATEGORIES.findIndex((x) => x.key === c.key) + 1 || 99,
    },
    expect: [201],
  });
  catBySlug.set(c.key, r.body.id);
  return r.body.id;
}
async function ensureTag(key) {
  const d = tagDefinition(key);
  if (!d) return null;
  if (tagBySlug.has(d.slug)) return tagBySlug.get(d.slug);
  const r = await api('/admin/tags', {
    method: 'POST',
    json: { slug: d.slug, name: { ar: d.ar, en: d.en } },
    expect: [201],
  });
  tagBySlug.set(d.slug, r.body.id);
  return r.body.id;
}

// photographs: downloaded once, uploaded through the normal admin flow (so metadata is stripped by the API)
const mediaByUrl = new Map(Object.entries(manifest.__media ?? {}));
async function uploadImage(url, alt, post) {
  if (mediaByUrl.has(url)) return mediaByUrl.get(url);
  const res = await fetch(url);
  if (!res.ok) return null;
  const type = (res.headers.get('content-type') ?? '').split(';')[0];
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(type) ||
    bytes.byteLength > 10 * 1024 * 1024 ||
    bytes.byteLength < 2000
  )
    return null;
  const name =
    basename(new URL(url).pathname)
      .replace(/[^\w.-]+/g, '_')
      .slice(0, 120) || 'photo';
  const target = await api('/admin/media/uploads', {
    method: 'POST',
    json: { fileName: name, mimeType: type, bytes: bytes.byteLength },
    expect: [201],
  });
  const put = await withRateLimit(() =>
    fetch(target.body.uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': type },
      body: bytes,
    }),
  );
  if (put.status !== 200) return null;
  const lang = post.site.locale;
  await api(`/admin/media/${target.body.mediaId}/complete`, {
    method: 'POST',
    json: {
      altText: { [lang]: alt.slice(0, 300) },
      licenseStatus: post.status === 'publish' ? 'pending-confirmation' : 'licence-check',
      licenseSource: `${post.site.host} (client blog)`,
      licenseNotes:
        'Imported from the client blog for the staging demo. Written confirmation of publication rights is pending.',
    },
    expect: [200],
  });
  mediaByUrl.set(url, target.body.mediaId);
  return target.body.mediaId;
}

// --category-covers: give every category WITHOUT a cover the cover photograph of its newest published pattern, so API
// clients can show a category tile photo. Only categories with a published pattern are touched; nothing is deleted.
if (flag('--category-covers')) {
  const published = [];
  for (let page = 1; ; page += 1) {
    const r = await api(`/admin/patterns?status=published&sort=updated&page=${page}&pageSize=100`, {
      expect: [200],
    });
    published.push(...r.body.items);
    if (!r.body.hasMore) break;
  }
  const catsNow = (await api('/categories', { expect: [200] })).body.items;
  let changed = 0;
  for (const c of catsNow) {
    if (c.coverMediaId) continue;
    const newest = published
      .filter((p) => p.categoryId === c.id && p.cover)
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0];
    if (!newest) continue;
    await api(`/admin/categories/${c.id}`, {
      method: 'PUT',
      json: {
        slug: c.slug,
        name: c.name,
        description: c.description,
        coverMediaId: newest.cover.id,
        sortOrder: c.sortOrder,
      },
      expect: [200],
    });
    changed += 1;
    console.log(`  ✓ cover set for category ${c.slug}`);
  }
  console.log(`\nCategory covers set for ${changed} categories.`);
  await api('/admin/auth/logout', { method: 'POST' });
  process.exit(0);
}

if (flag('--rebuild')) {
  const media = [];
  for (let page = 1; ; page += 1) {
    const r = await api(`/admin/media?page=${page}&pageSize=100`, { expect: [200] });
    media.push(...r.body.items);
    if (!r.body.hasMore) break;
  }
  const byName = new Map(media.map((m) => [m.fileName, m.id]));
  const nameOf = (url) =>
    basename(new URL(url).pathname)
      .replace(/[^\w.-]+/g, '_')
      .slice(0, 120) || 'photo';
  let rebuilt = 0;
  for (const p of all) {
    const knownId = existingSources.get(p.url);
    const known = knownId ? { id: knownId } : null;
    if (!known) continue;
    const imageIds = new Map();
    // The deployed Worker may predate the chunked media usage fix: stay under 49 distinct photographs per article.
    const usable = p.allImages.filter((url) => byName.has(nameOf(url)));
    for (const url of samplePhotos(usable, Number(option('--rebuild-max', '45')))) {
      imageIds.set(url, byName.get(nameOf(url)));
    }
    if (imageIds.size === 0) continue;
    const detail = (await api(`/admin/patterns/${known.id}`, { expect: [200] })).body;
    const article = ArticleDocumentSchema.parse({
      ...blocksToArticle(p.blocks, { seed: p.slug, imageIds, fallbackAlt: p.title }),
      revision: detail.article.revision + 1,
    });
    await api(`/admin/patterns/${known.id}`, {
      method: 'PATCH',
      json: { expectedRevision: detail.article.revision, article },
      expect: [200],
    });
    rebuilt += 1;
    console.log(
      `  ↻ rebuilt ${p.site.locale} ${p.title.slice(0, 55)} (${imageIds.size} photos, ${article.content.content.length} blocks)`,
    );
  }
  console.log(`\nRebuilt ${rebuilt} articles. Nothing was uploaded or deleted.`);
  await api('/admin/auth/logout', { method: 'POST' });
  process.exit(0);
}

const results = { published: 0, drafts: 0, skipped: 0, failed: 0, photos: 0 };
const created = [];
for (const p of chosen) {
  if (
    manifest[p.url] ||
    existingSources.has(p.url) ||
    existingSlugs.has(p.slug) ||
    existingTitles.has(normTitle(p.title))
  ) {
    console.log(`  = duplicate, skipped: ${p.title.slice(0, 60)}`);
    results.skipped += 1;
    continue;
  }
  try {
    const imageIds = new Map();
    // Four photographs at a time: fast enough for ~40 photos per article, gentle on the Worker.
    for (let i = 0; i < p.images.length; i += 4) {
      const batch = p.images.slice(i, i + 4);
      const ids = await Promise.all(
        batch.map((url) => uploadImage(url, p.title, p).catch(() => null)),
      );
      batch.forEach((url, k) => {
        const id = ids[k];
        if (id) imageIds.set(url, id);
      });
    }
    const coverUrl = p.images.find((u) => imageIds.has(u));
    if (!coverUrl) throw new Error('no usable cover photograph');
    results.photos += imageIds.size;
    const article = ArticleDocumentSchema.parse(
      blocksToArticle(p.blocks, { seed: p.slug, imageIds, fallbackAlt: p.title }),
    );
    const categoryId = await ensureCategory(
      p.category === FALLBACK_CATEGORY ? FALLBACK_CATEGORY : p.category,
    );
    const tagIds = (await Promise.all(p.tags.map(ensureTag))).filter(Boolean);
    const made = await api('/admin/patterns', {
      method: 'POST',
      json: {
        slug: p.slug,
        locale: p.site.locale,
        title: p.title,
        summary: p.summary,
        coverMediaId: imageIds.get(coverUrl),
        categoryId,
        tagIds,
        difficulty: p.difficulty,
        designer: { name: p.site.name, url: p.site.url },
        credits: [
          { label: p.site.locale === 'ar' ? 'الباترون الأصلي' : 'Original pattern', url: p.url },
        ],
        protected: true,
        article,
      },
      expect: [201],
    });
    let status = 'draft';
    if (p.status === 'publish') {
      await api(`/admin/patterns/${made.body.id}/publish`, {
        method: 'POST',
        json: { expectedRevision: made.body.article.revision },
        expect: [200],
      });
      status = 'published';
      results.published += 1;
    } else results.drafts += 1;
    manifest[p.url] = made.body.id;
    manifest.__media = Object.fromEntries(mediaByUrl);
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
    created.push({ id: made.body.id, post: p, status });
    console.log(
      `  + ${status.padEnd(9)} ${p.site.locale} ${p.title.slice(0, 60)} (${imageIds.size} photos)`,
    );
  } catch (error) {
    results.failed += 1;
    console.log(
      `  ! failed: ${p.title.slice(0, 50)}: ${String(error.message ?? error).slice(0, 160)}`,
    );
  }
}
manifest.__media = Object.fromEntries(mediaByUrl);
writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));

// featured: 6 published patterns, mixed languages, spread across categories, best first
const pool = created
  .filter((c) => c.status === 'published')
  .sort((a, b) => b.post.score - a.post.score);
const featured = [];
const perCat = new Map();
for (let round = 0; featured.length < 6 && round < 6; round += 1) {
  for (const lang of ['ar', 'en']) {
    const pick = pool.find(
      (c) =>
        c.post.site.locale === lang &&
        !featured.includes(c) &&
        (perCat.get(c.post.category.key) ?? 0) < 1 + Math.floor(round / 2),
    );
    if (pick && featured.length < 6) {
      featured.push(pick);
      perCat.set(pick.post.category.key, (perCat.get(pick.post.category.key) ?? 0) + 1);
    }
  }
}
if (featured.length) {
  await api('/admin/featured-patterns', {
    method: 'PUT',
    json: { patternIds: featured.map((f) => f.id) },
    expect: [200],
  });
  console.log(`  ✓ featured ${featured.length} patterns`);
}

// optional: remove the obsolete synthetic content (owner only), after the replacement exists
if (flag('--remove-synthetic') && results.published > 0) {
  const synthetic = existing.filter((p) => p.designer?.name === 'Synthetic Designer');
  for (const p of synthetic)
    await api(`/admin/patterns/${p.id}`, { method: 'DELETE', expect: [200, 404, 409] });
  const media = (await api('/admin/media?pageSize=100', { expect: [200] })).body.items.filter(
    (m) => m.license?.source === 'synthetic',
  );
  for (const m of media)
    await api(`/admin/media/${m.id}`, { method: 'DELETE', expect: [200, 404, 409] });
  for (const slug of ['baskets'])
    if (catBySlug.has(slug))
      await api(`/admin/categories/${catBySlug.get(slug)}`, {
        method: 'DELETE',
        expect: [200, 404, 409],
      });
  for (const slug of ['beginner-friendly', 'gift'])
    if (tagBySlug.has(slug))
      await api(`/admin/tags/${tagBySlug.get(slug)}`, {
        method: 'DELETE',
        expect: [200, 404, 409],
      });
  console.log(`  ✓ removed ${synthetic.length} synthetic patterns and their test media`);
}

await api('/admin/auth/logout', { method: 'POST' });
console.log(
  `\nDone: ${results.published} published, ${results.drafts} drafts, ${results.skipped} duplicates skipped, ${results.failed} failed, ${results.photos} photographs uploaded.`,
);
process.exit(results.failed > 0 ? 1 : 0);
