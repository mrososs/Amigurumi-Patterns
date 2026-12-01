/**
 * Reader journey against the DEPLOYED staging API, using the real catalogue.
 *
 *   node scripts/journey-staging.mjs --env-file .demo-credentials/demo-accounts.txt
 *
 * Reader A is the persistent demo reader (DEMO_READER_* in the env file); reader B is a throwaway account created and
 * deleted by this script. Everything A creates is removed again at the end. Checks discovery, reading, favourites, progress,
 * sticky notes, highlights, My Notebook (incl. reminder mirroring), cross-user isolation and account deletion.
 * Credentials come from the env file, are sent only to the API and are never printed.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev/api/v1';
const envFile = process.argv[process.argv.indexOf('--env-file') + 1];
if (!envFile) throw new Error('--env-file is required');
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);

const uuid7 = () => {
  const h = randomUUID().replaceAll('-', '');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-7${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`;
};
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
};
async function call(path, { method = 'GET', token, json, raw } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (json !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(API + path, {
    method,
    headers,
    body: raw ?? (json === undefined ? undefined : JSON.stringify(json)),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers };
}

// ── sign in ──────────────────────────────────────────────────────────────
const loginA = await call('/auth/login', {
  method: 'POST',
  json: { email: env.DEMO_READER_EMAIL, password: env.DEMO_READER_PASSWORD },
});
check(
  'demo reader signs in',
  loginA.status === 200 && !!loginA.body?.tokens?.accessToken,
  `status ${loginA.status}`,
);
const A = loginA.body?.tokens?.accessToken;
const emailB = `journey-${randomBytes(4).toString('hex')}@example.test`;
const regB = await call('/auth/register', {
  method: 'POST',
  json: {
    email: emailB,
    password: `Journey-${randomUUID()}`,
    displayName: 'Journey B',
    locale: 'en',
    acceptedTerms: true,
  },
});
check('throwaway reader B registers', regB.status === 201, `status ${regB.status}`);
const B = regB.body?.tokens?.accessToken;

// ── discovery ────────────────────────────────────────────────────────────
const home = await call('/home?locale=ar', { token: A });
check(
  'home answers with featured patterns',
  home.status === 200 && home.body?.featured?.length > 0,
  `featured ${home.body?.featured?.length}`,
);
const listAr = await call('/patterns?locale=ar&pageSize=50', { token: A });
const listEn = await call('/patterns?locale=en&pageSize=50', { token: A });
check('Arabic catalogue is not empty', listAr.body?.total > 0, `total ${listAr.body?.total}`);
check('English catalogue is not empty', listEn.body?.total > 0, `total ${listEn.body?.total}`);
const cats = await call('/categories');
check(
  'categories listed with at least one published pattern',
  cats.body?.items?.some((c) => c.patternCount > 0),
);
const real = (listAr.body?.items ?? []).find((p) => !/synthetic/i.test(p.designer?.name ?? ''));
check('a real (non-synthetic) pattern exists', !!real);

// ── reading ──────────────────────────────────────────────────────────────
const detail = await call(`/patterns/${real?.id}`, { token: A });
check('pattern detail opens', detail.status === 200, `status ${detail.status}`);
const blocks = detail.body?.article?.content?.content ?? [];
const images = blocks.filter((b) => b.type === 'image');
check(
  'article has inline photographs and structure',
  images.length >= 3 &&
    blocks.some((b) => b.type === 'heading') &&
    blocks.some((b) => b.type === 'bulletList' || b.type === 'orderedList'),
  `images ${images.length}`,
);
check(
  'source link and designer attribution are present',
  !!detail.body?.credits?.[0]?.url && !!detail.body?.designer?.name,
);
const mediaOf = (id) =>
  Array.isArray(detail.body?.media)
    ? detail.body.media.find((m) => m.id === id)
    : detail.body?.media?.[id];
let brokenImages = 0;
for (const url of [
  detail.body?.cover?.variants?.[0]?.url,
  ...images.slice(0, 6).map((i) => mediaOf(i.attrs.mediaId)?.variants?.[0]?.url),
]) {
  const r = url ? await fetch(url) : null;
  if (!r || r.status !== 200 || !(r.headers.get('content-type') ?? '').startsWith('image/'))
    brokenImages += 1;
}
check(
  'cover and inline photographs load (public, no credentials)',
  brokenImages === 0,
  `${brokenImages} broken`,
);
const anon = await call(`/patterns/${real?.id}`);
check('favourite flag is absent for anonymous readers', anon.body && !('favorited' in anon.body));

// ── favourites, progress, annotations ───────────────────────────────────
check(
  'favourite added',
  (await call(`/me/favorites/${real?.id}`, { method: 'PUT', token: A })).status === 200,
);
check(
  'favourites list shows it',
  (await call('/me/favorites', { token: A })).body?.items?.some((f) => f.pattern?.id === real?.id),
);
check(
  'detail shows favorited=true to the owner',
  (await call(`/patterns/${real?.id}`, { token: A })).body?.favorited === true,
);
const firstPara = blocks.find((b) => b.type === 'paragraph' && b.content?.[0]?.text?.length >= 12);
const para = firstPara ?? blocks.find((b) => b.type === 'bulletList')?.content?.[0]?.content?.[0];
const text = para?.content?.[0]?.text ?? '';
const anchor = {
  blockId: para?.attrs?.id,
  start: 0,
  end: Math.min(text.length, 12),
  quote: text.slice(0, 12),
  prefix: '',
  suffix: text.slice(12, 20),
  articleRevision: detail.body?.article?.revision ?? 1,
};
check(
  'reading progress saved',
  (
    await call(`/me/progress/${real?.id}`, {
      method: 'PUT',
      token: A,
      json: {
        scrollRatio: 0.4,
        blockId: anchor.blockId,
        articleRevision: anchor.articleRevision,
        completed: false,
      },
    })
  ).status === 200,
);
const noteId = uuid7();
const hlId = uuid7();
check(
  'sticky note saved',
  (
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: A,
      json: { patternId: real?.id, anchor, body: 'Use 2.0 mm hook', color: 'yellow' },
    })
  ).status === 200,
);
check(
  'highlight saved',
  (
    await call(`/me/highlights/${hlId}`, {
      method: 'PUT',
      token: A,
      json: { patternId: real?.id, anchor, color: 'pink' },
    })
  ).status === 200,
);

// ── My Notebook (separate from pattern notes) ───────────────────────────
const nid = uuid7();
const nb = await call('/me/notebook/notes', {
  method: 'POST',
  token: A,
  json: {
    id: nid,
    type: 'shopping',
    title: 'Journey shopping list',
    items: [{ id: uuid7(), text: 'Cotton yarn', done: false, quantity: '2 skeins' }],
    reminder: { date: '2099-01-01', time: '09:30', timezone: 'Asia/Riyadh' },
  },
});
check(
  'notebook note created (201)',
  nb.status === 201,
  `status ${nb.status} ${JSON.stringify(nb.body?.error ?? '')}`,
);
check(
  'notebook replay with the same id is idempotent (200)',
  (
    await call('/me/notebook/notes', {
      method: 'POST',
      token: A,
      json: { id: nid, title: 'ignored' },
    })
  ).status === 200,
);
const upd = await call(`/me/notebook/notes/${nid}`, {
  method: 'PATCH',
  token: A,
  json: { expectedUpdatedAt: nb.body?.updatedAt, pinned: true },
});
check('notebook note pinned', upd.status === 200 && upd.body?.pinned === true);
check(
  'stale notebook update is a 409',
  (
    await call(`/me/notebook/notes/${nid}`, {
      method: 'PATCH',
      token: A,
      json: { expectedUpdatedAt: nb.body?.updatedAt, title: 'stale' },
    })
  ).status === 409,
);
check(
  'notebook reminder is mirrored into reminders',
  (await call('/me/reminders', { token: A })).body?.items?.some((r) => r.notebookNoteId === nid),
);
check(
  'notebook summary counts it',
  (await call('/me/notebook/summary', { token: A })).body?.active >= 1,
);

// ── isolation: reader B sees none of A's private data ───────────────────
check(
  'B cannot read A’s notebook note (404)',
  (await call(`/me/notebook/notes/${nid}`, { token: B })).status === 404,
);
check('B’s notebook is empty', (await call('/me/notebook/notes', { token: B })).body?.total === 0);
check(
  'B’s favourites are empty',
  (await call('/me/favorites', { token: B })).body?.items?.length === 0,
);
check(
  'B sees none of A’s pattern notes or highlights',
  (await call('/me/notes', { token: B })).body?.items?.length === 0 &&
    (await call('/me/highlights', { token: B })).body?.items?.length === 0,
);
check(
  'B cannot delete A’s note (404)',
  (await call(`/me/notes/${noteId}`, { method: 'DELETE', token: B })).status === 404,
);

// ── cleanup: leave the demo reader clean, delete the throwaway ──────────
check(
  'notebook note deleted',
  (await call(`/me/notebook/notes/${nid}`, { method: 'DELETE', token: A })).status === 200,
);
await call(`/me/notes/${noteId}`, { method: 'DELETE', token: A });
await call(`/me/highlights/${hlId}`, { method: 'DELETE', token: A });
await call(`/me/favorites/${real?.id}`, { method: 'DELETE', token: A });
check(
  'throwaway reader deleted and locked out',
  (await call('/me', { method: 'DELETE', token: B })).status === 200 &&
    (await call('/me', { token: B })).status === 401,
);

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
