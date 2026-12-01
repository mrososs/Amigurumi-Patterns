/**
 * LIVE API SWEEP: calls EVERY contract operation against a real Worker with the production API client
 * (`createApiClient` + HTTP transport) and strict response validation (`validateResponses: true`), then writes
 * a result row per operation: the real HTTP status and whether the body matched its Zod schema.
 *
 *   E2E_TARGET=local   (default)  http://localhost:8788   full sweep including every admin operation
 *   E2E_TARGET=staging            the deployed Worker      reader + public operations only (no admin account exists)
 *
 *   pnpm --filter @amigurumi/e2e exec tsx scripts/live-api-sweep.ts [outFile.json]
 *
 * It creates synthetic records and removes what the contract allows it to remove. Local only by default: the sweep
 * invites and disables an administrator and creates an advertising placement (there is no delete operation for
 * either), so it must not run against staging.
 */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ApiClientError,
  createApiClient,
  createHttpTransport,
  createMemoryTokenStore,
  type ApiClient,
} from '@amigurumi/api-client';
import { routes } from '@amigurumi/contracts';
import { article, heading, paragraph } from '@amigurumi/article-schema';
import { makePng } from '../helpers/png.ts';

const target = process.env.E2E_TARGET === 'staging' ? 'staging' : 'local';
const ORIGIN =
  target === 'staging'
    ? 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev'
    : (process.env.E2E_LOCAL_API ?? 'http://localhost:8788');
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'owner@example.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'Synthetic-Admin-Pass-1',
};
const out = process.argv[2];

interface Row {
  operationId: string;
  expected: string;
  status: number | null;
  contract: 'valid' | 'invalid' | 'n/a';
  note: string;
}
const rows = new Map<string, Row>();
const allOps = (routes as readonly { operationId: string }[]).map((r) => r.operationId);

/** A tiny cookie jar so the admin session cookie (HttpOnly in a browser) works from Node. */
function cookieFetch(): typeof fetch {
  let cookie = '';
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set('Origin', 'http://localhost:4200');
    if (cookie) headers.set('Cookie', cookie);
    const res = await fetch(input, { ...init, headers });
    const set = res.headers.getSetCookie();
    for (const line of set) {
      const pair = line.split(';')[0] ?? '';
      if (/=;?$/.test(pair) || /Max-Age=0/i.test(line)) cookie = '';
      else if (pair) cookie = pair;
    }
    return res;
  };
}

function client(kind: 'mobile' | 'admin', tokens = createMemoryTokenStore()): ApiClient {
  return createApiClient({
    tokens,
    validateResponses: true,
    transport: createHttpTransport({
      baseUrl: ORIGIN,
      clientKind: kind,
      ...(kind === 'admin' ? { fetchImpl: cookieFetch() } : {}),
    }),
  });
}

async function step<T>(
  operationId: string,
  expected: string,
  run: () => Promise<T>,
  options: { expectError?: number } = {},
): Promise<T | undefined> {
  const row: Row = { operationId, expected, status: null, contract: 'n/a', note: '' };
  try {
    const value = await run();
    row.status = 200;
    row.contract = 'valid';
    if (options.expectError) {
      row.note = `expected ${options.expectError} but the call succeeded`;
      row.contract = 'invalid';
    }
    rows.set(`${operationId}|${expected}`, row);
    return value;
  } catch (error) {
    if (error instanceof ApiClientError) {
      row.status = error.status;
      row.contract =
        error.code === 'internal_error' && /contract/.test(error.message) ? 'invalid' : 'valid';
      row.note = `${error.code}${error.details[0] ? ` (${error.details[0].path}: ${error.details[0].message})` : ''}`;
      if (options.expectError && error.status === options.expectError)
        row.note = `documented ${error.code}`;
      else if (options.expectError) row.contract = 'invalid';
      else
        row.contract =
          error.code === 'internal_error' && /contract/.test(error.message) ? 'invalid' : 'invalid';
    } else {
      row.note = error instanceof Error ? error.message : String(error);
      row.contract = 'invalid';
    }
    rows.set(`${operationId}|${expected}`, row);
    return undefined;
  }
}

const uid = Date.now().toString(36);

/**
 * Local only. The API cannot create a notification (they come from the reminder scheduler) and cannot delete an ad
 * placement (one per slot, no delete operation), so the sweep prepares those rows in the throw-away LOCAL database and
 * then exercises the real endpoints. It is never used against staging.
 */
function localD1(sql: string): void {
  if (target !== 'local') throw new Error('localD1 is for the local Worker only');
  execSync(`pnpm exec wrangler d1 execute DB --local --command "${sql}"`, {
    cwd: resolve(import.meta.dirname, '../../../apps/api'),
    stdio: 'ignore',
  });
}
const reader = {
  email: `sweep-${uid}@example.test`,
  password: `Sweep-${uid}-Pass-1`,
  displayName: 'Sweep',
};
// ids must be valid UUIDs (hex only), so derive 8 hex digits from the run id
const hexUid = Array.from(uid)
  .map((ch) => ch.charCodeAt(0).toString(16))
  .join('')
  .slice(-8)
  .padStart(8, '0');
const nid = (n: number) => `0197a1f0-5000-7000-8000-${hexUid}${String(n).padStart(4, '0')}`;
const NOTE_ID = nid(1);
const HIGHLIGHT_ID = nid(2);

async function main() {
  const guest = client('mobile');
  const app = client('mobile');

  // ── public ──────────────────────────────────────────────────────────────
  await step('getConfig', '200', () => guest.call('getConfig'));
  await step('getAdConfig', '200', () => guest.call('getAdConfig'));
  const cats = await step('listCategories', '200', () => guest.call('listCategories'));
  await step('listTags', '200', () => guest.call('listTags'));
  await step('getHomeFeed', '200', () => guest.call('getHomeFeed', {}));
  const list = await step('listPatterns', '200', () => guest.call('listPatterns', {}));
  await step('searchPatterns', '200', () =>
    guest.call('searchPatterns', { query: { q: 'bunny' } }),
  );
  const pattern = list?.items[0];
  if (pattern)
    await step('getPattern', '200', () => guest.call('getPattern', { params: { id: pattern.id } }));
  await step(
    'getPattern',
    '404 unknown id',
    () => guest.call('getPattern', { params: { id: nid(99) } }),
    { expectError: 404 },
  );
  await step('ingestAnalytics', '202', () =>
    guest.call('ingestAnalytics', {
      body: {
        events: [
          {
            name: 'app_open',
            occurredAt: new Date().toISOString(),
            anonymousId: nid(50),
            sessionId: nid(51),
            locale: 'en',
          },
        ],
      },
    }),
  );

  // ── reader account ──────────────────────────────────────────────────────
  const registered = await step('register', '201', () =>
    app.call('register', { body: { ...reader, locale: 'en', acceptedTerms: true } }),
  );
  if (registered) {
    await step(
      'register',
      '409 duplicate email',
      () =>
        client('mobile').call('register', {
          body: { ...reader, locale: 'en', acceptedTerms: true },
        }),
      { expectError: 409 },
    );
    await step(
      'login',
      '401 wrong password',
      () =>
        client('mobile').call('login', {
          body: { email: reader.email, password: 'wrong-password-123' },
        }),
      { expectError: 401 },
    );
    const second = client('mobile');
    await step('login', '200', () =>
      second.call('login', {
        body: { email: reader.email, password: reader.password, deviceLabel: 'sweep device' },
      }),
    );
    await step('refresh', '200 rotation', () => {
      const t = app.tokens.get();
      if (!t) throw new Error('no tokens');
      return guest.call('refresh', { body: { refreshToken: t.refreshToken } }).then((fresh) => {
        app.tokens.set(fresh);
        return fresh;
      });
    });
    await step('getMe', '200', () => app.call('getMe'));
    await step('updateMe', '200', () =>
      app.call('updateMe', { body: { displayName: 'Sweep Reader' } }),
    );
    const sessions = await step('listMySessions', '200', () => app.call('listMySessions'));
    const other = sessions?.items.find((s) => !s.current);
    if (other)
      await step('revokeMySession', '200', () =>
        app.call('revokeMySession', { params: { id: other.id } }),
      );

    if (pattern) {
      await step('addFavorite', '200', () =>
        app.call('addFavorite', { params: { patternId: pattern.id } }),
      );
      await step('listFavorites', '200', () => app.call('listFavorites', {}));
      await step('putProgress', '200', () =>
        app.call('putProgress', {
          params: { patternId: pattern.id },
          body: { scrollRatio: 0.4, blockId: null, articleRevision: 1 },
        }),
      );
      await step('getProgress', '200', () =>
        app.call('getProgress', { params: { patternId: pattern.id } }),
      );
      await step('listProgress', '200', () => app.call('listProgress', {}));
      const anchor = {
        blockId: 'b_intro___',
        start: 0,
        end: 6,
        quote: 'Cotton',
        prefix: '',
        suffix: ' yarn, a 2.5 mm hook',
        articleRevision: 1,
      };
      await step('putHighlight', '200', () =>
        app.call('putHighlight', {
          params: { id: HIGHLIGHT_ID },
          body: { patternId: pattern.id, anchor, color: 'yellow' },
        }),
      );
      await step('listHighlights', '200', () => app.call('listHighlights', {}));
      await step('putStickyNote', '200', () =>
        app.call('putStickyNote', {
          params: { id: NOTE_ID },
          body: { patternId: pattern.id, anchor, body: 'sweep note', color: 'pink' },
        }),
      );
      await step('listStickyNotes', '200', () => app.call('listStickyNotes', {}));
      await step('deleteHighlight', '200', () =>
        app.call('deleteHighlight', { params: { id: HIGHLIGHT_ID } }),
      );
      await step('deleteStickyNote', '200', () =>
        app.call('deleteStickyNote', { params: { id: NOTE_ID } }),
      );
      await step('removeFavorite', '200', () =>
        app.call('removeFavorite', { params: { patternId: pattern.id } }),
      );
    }
    await step('getReadingPreferences', '200', () => app.call('getReadingPreferences'));
    await step('updateReadingPreferences', '200', () =>
      app.call('updateReadingPreferences', { body: { theme: 'sepia', fontSize: 21 } }),
    );
    const reminderBody = {
      patternId: null,
      title: 'Sweep reminder',
      time: '20:30',
      repeat: 'daily',
      weekdays: [] as number[],
      date: null,
      timezone: 'Asia/Riyadh',
      enabled: true,
    } as const;
    const reminder = await step('createReminder', '201', () =>
      app.call('createReminder', { body: reminderBody }),
    );
    await step('listReminders', '200', () => app.call('listReminders'));
    if (reminder) {
      await step('updateReminder', '200', () =>
        app.call('updateReminder', {
          params: { id: reminder.id },
          body: { ...reminderBody, enabled: false },
        }),
      );
      await step('deleteReminder', '200', () =>
        app.call('deleteReminder', { params: { id: reminder.id } }),
      );
    }
    // my notebook (private personal notes, contract update 3)
    const notebookId = nid(60);
    const notebookBody = {
      id: notebookId,
      type: 'shopping' as const,
      category: 'shopping' as const,
      title: 'Sweep shopping list',
      items: [{ id: nid(61), text: 'Safety eyes', done: false, quantity: '24 mm' }],
    };
    await step('listNotebookNotes', '200 empty', () => app.call('listNotebookNotes', {}));
    await step('getNotebookSummary', '200', () => app.call('getNotebookSummary'));
    const notebook = await step('createNotebookNote', '201', () =>
      app.call('createNotebookNote', { body: notebookBody }),
    );
    await step('createNotebookNote', '200 replay of the same id', () =>
      app.call('createNotebookNote', { body: notebookBody }),
    );
    await step(
      'createNotebookNote',
      '400 items on an ordinary note',
      () =>
        app.call('createNotebookNote', {
          body: {
            type: 'note',
            title: 'x',
            items: notebookBody.items.map((i) => ({ ...i, quantity: null })),
          },
        }),
      { expectError: 400 },
    );
    if (notebook) {
      await step('getNotebookNote', '200', () =>
        app.call('getNotebookNote', { params: { id: notebookId } }),
      );
      await step('listNotebookNotes', '200 search and filter', () =>
        app.call('listNotebookNotes', {
          query: { q: 'sweep', category: 'shopping', view: 'active' },
        }),
      );
      await step('updateNotebookNote', '200 pin', () =>
        app.call('updateNotebookNote', {
          params: { id: notebookId },
          body: { pinned: true, expectedUpdatedAt: notebook.updatedAt },
        }),
      );
      await step(
        'updateNotebookNote',
        '409 stale expectedUpdatedAt',
        () =>
          app.call('updateNotebookNote', {
            params: { id: notebookId },
            body: { pinned: false, expectedUpdatedAt: notebook.updatedAt },
          }),
        { expectError: 409 },
      );
      await step('archiveNotebookNote', '200', () =>
        app.call('archiveNotebookNote', { params: { id: notebookId } }),
      );
      await step('restoreNotebookNote', '200', () =>
        app.call('restoreNotebookNote', { params: { id: notebookId } }),
      );
      const stranger = client('mobile');
      const strangerAccount = await stranger.call('register', {
        body: {
          email: `sweep-other-${uid}@example.test`,
          password: `Sweep-${uid}-Pass-2`,
          displayName: 'Other',
          locale: 'en',
          acceptedTerms: true,
        },
      });
      stranger.tokens.set(strangerAccount.tokens);
      await step(
        'getNotebookNote',
        '404 for another reader',
        () => stranger.call('getNotebookNote', { params: { id: notebookId } }),
        { expectError: 404 },
      );
      await step(
        'updateNotebookNote',
        '404 for another reader',
        () =>
          stranger.call('updateNotebookNote', {
            params: { id: notebookId },
            body: { pinned: true, expectedUpdatedAt: notebook.updatedAt },
          }),
        { expectError: 404 },
      );
      await stranger.call('deleteMe');
      await step('deleteNotebookNote', '200', () =>
        app.call('deleteNotebookNote', { params: { id: notebookId } }),
      );
    }
    if (target === 'local') {
      localD1(
        `INSERT INTO notifications (id, user_id, kind, title, body, created_at) VALUES ('${nid(70)}', '${registered.user.id}', 'system', 'Sweep notification', 'Seeded for markNotificationRead', '${new Date().toISOString()}')`,
      );
    }
    const notifications = await step('listNotifications', '200', () =>
      app.call('listNotifications', {}),
    );
    await step('getUnreadCount', '200', () => app.call('getUnreadCount'));
    const firstNote = notifications?.items[0];
    if (firstNote)
      await step('markNotificationRead', '200', () =>
        app.call('markNotificationRead', { params: { id: firstNote.id } }),
      );
    await step('markAllNotificationsRead', '200', () => app.call('markAllNotificationsRead'));
    await step('getNotificationPreferences', '200', () => app.call('getNotificationPreferences'));
    await step('updateNotificationPreferences', '200', () =>
      app.call('updateNotificationPreferences', {
        body: { newPatterns: true, reminders: false, announcements: true },
      }),
    );
    await step('registerDevice', '200', () =>
      app.call('registerDevice', {
        body: { platform: 'android', token: `sweep-token-${uid}-0123456789`, locale: 'en' },
      }),
    );
    await step('resendVerification', '200', () => app.call('resendVerification'));
    await step(
      'verifyEmail',
      '400 invalid token',
      () => guest.call('verifyEmail', { body: { token: 'x'.repeat(40) } }),
      { expectError: 400 },
    );
    await step('forgotPassword', '200', () =>
      guest.call('forgotPassword', { body: { email: reader.email } }),
    );
    await step(
      'resetPassword',
      '400 invalid token',
      () =>
        guest.call('resetPassword', {
          body: { token: 'x'.repeat(40), password: 'Another-Strong-Pass-1' },
        }),
      { expectError: 400 },
    );

    // raw byte operations
    const png = new Blob([new Uint8Array(makePng(120, 160, [200, 80, 120]))], {
      type: 'image/png',
    });
    await step('uploadMyAvatar', '200', async () => app.callRaw('uploadMyAvatar', { upload: png }));
    await step('getMyAvatar', '200 bytes', async () => {
      const r = await app.callRaw('getMyAvatar');
      if (!r.blob || r.blob.size === 0) throw new Error('empty avatar');
      return r;
    });
    await step('deleteMyAvatar', '200', () => app.call('deleteMyAvatar'));
    await step(
      'uploadMyAvatar',
      '415 wrong type',
      async () =>
        app.callRaw('uploadMyAvatar', { upload: new Blob(['hello'], { type: 'text/plain' }) }),
      { expectError: 415 },
    );
  }

  if (target === 'local') await adminSweep(cats?.items[0]?.id ?? null, guest);

  if (registered) {
    // the admin section above suspends and restores this reader, which correctly revokes its sessions: sign in again
    const fresh = await step('login', '200 after reinstatement', () =>
      guest.call('login', { body: { email: reader.email, password: reader.password } }),
    );
    if (fresh) app.tokens.set(fresh.tokens);
    await step('logout', '200', () => {
      const t = app.tokens.get();
      if (!t) throw new Error('no tokens');
      return app.call('logout', { body: { refreshToken: t.refreshToken } });
    });
    const again = client('mobile');
    await again
      .call('login', { body: { email: reader.email, password: reader.password } })
      .catch(() => undefined);
    await step('deleteMe', '200', () => again.call('deleteMe'));
  }

  const missing = allOps.filter((op) => ![...rows.keys()].some((k) => k.startsWith(`${op}|`)));
  const result = {
    target,
    origin: ORIGIN,
    at: new Date().toISOString(),
    total: allOps.length,
    exercised: allOps.length - missing.length,
    notExercised: missing,
    rows: [...rows.values()],
  };
  const bad = result.rows.filter((r) => r.contract === 'invalid');
  console.log(
    `${target}: ${result.exercised}/${result.total} operations exercised, ${bad.length} unexpected results`,
  );
  for (const r of bad)
    console.log(
      `  UNEXPECTED ${r.operationId} [${r.expected}] status=${String(r.status)} ${r.note}`,
    );
  if (missing.length) console.log(`  not exercised: ${missing.join(', ')}`);
  if (out) writeFileSync(out, JSON.stringify(result, null, 2));
  process.exitCode = bad.length ? 1 : 0;
}

async function adminSweep(categoryId: string | null, guest: ApiClient) {
  const admin = client('admin');
  const login = await step('adminLogin', '200', () => admin.call('adminLogin', { body: ADMIN }));
  if (!login) return;
  await step(
    'adminLogin',
    '401 wrong password',
    () =>
      client('admin').call('adminLogin', {
        body: { email: ADMIN.email, password: 'wrong-password-123' },
      }),
    { expectError: 401 },
  );
  await step('adminMe', '200', () => admin.call('adminMe'));
  await step('adminAnalyticsOverview', '200', () =>
    admin.call('adminAnalyticsOverview', { query: { range: '7d' } }),
  );
  await step('adminListAdPlacements', '200', () => admin.call('adminListAdPlacements'));
  const placementBody = {
    slot: 'home-between-sections',
    provider: 'admob',
    format: 'banner',
    adUnitId: `ca-app-pub-3940256099942544/6300978111`,
    testMode: true,
    enabled: false,
    everyNth: null,
    reservedHeight: 100,
  } as const;
  if (target === 'local') localD1("DELETE FROM ad_placements WHERE slot = 'explore-grid'");
  const placements = await admin.call('adminListAdPlacements').catch(() => undefined);
  const existing = placements?.items.find((p) => p.slot === 'explore-grid');
  if (!existing)
    await step('adminCreateAdPlacement', '201', () =>
      admin.call('adminCreateAdPlacement', {
        body: { ...placementBody, slot: 'explore-grid', everyNth: 6 },
      }),
    );
  await step(
    'adminCreateAdPlacement',
    '409 duplicate slot',
    () =>
      admin.call('adminCreateAdPlacement', {
        body: { ...placementBody, slot: 'explore-grid', everyNth: 6 },
      }),
    { expectError: 409 },
  );
  const target1 =
    existing ?? (await admin.call('adminListAdPlacements').catch(() => undefined))?.items[0];
  if (target1)
    await step('adminUpdateAdPlacement', '200', () =>
      admin.call('adminUpdateAdPlacement', {
        params: { id: target1.id },
        body: {
          ...placementBody,
          slot: target1.slot,
          everyNth: target1.slot === 'explore-grid' ? 6 : null,
        },
      }),
    );

  // taxonomy
  const category = await step('adminCreateCategory', '201', () =>
    admin.call('adminCreateCategory', {
      body: {
        slug: `sweep-${uid}`,
        name: { ar: 'تجربة', en: 'Sweep' },
        description: null,
        coverMediaId: null,
        sortOrder: 99,
      },
    }),
  );
  if (category)
    await step('adminUpdateCategory', '200', () =>
      admin.call('adminUpdateCategory', {
        params: { id: category.id },
        body: {
          slug: `sweep-${uid}`,
          name: { ar: 'تجربة ٢', en: 'Sweep 2' },
          description: null,
          coverMediaId: null,
          sortOrder: 98,
        },
      }),
    );
  const tag = await step('adminCreateTag', '201', () =>
    admin.call('adminCreateTag', {
      body: { slug: `sweep-tag-${uid}`, name: { ar: 'وسم', en: 'Tag' } },
    }),
  );
  if (tag)
    await step('adminUpdateTag', '200', () =>
      admin.call('adminUpdateTag', {
        params: { id: tag.id },
        body: { slug: `sweep-tag-${uid}`, name: { ar: 'وسم ٢', en: 'Tag 2' } },
      }),
    );

  // media: the real three steps, with real bytes
  const bytes = makePng(480, 600, [120, 160, 220]);
  const upload = await step('adminCreateMediaUpload', '201', () =>
    admin.call('adminCreateMediaUpload', {
      body: { fileName: `sweep-${uid}.png`, mimeType: 'image/png', bytes: bytes.length },
    }),
  );
  let mediaId: string | null = null;
  if (upload) {
    mediaId = upload.mediaId;
    const url = new URL(upload.uploadUrl);
    await step(
      'adminUploadMediaContent',
      '403 forged signature',
      async () => {
        const bad = new URL(url);
        bad.searchParams.set('signature', 'f'.repeat(64));
        const res = await fetch(bad, {
          method: 'PUT',
          headers: upload.headers,
          body: new Uint8Array(bytes),
        });
        if (!res.ok) throw new ApiClientError({ code: 'forbidden', status: res.status });
        return res;
      },
      { expectError: 403 },
    );
    await step('adminUploadMediaContent', '200 signed PUT, no cookie', async () => {
      const res = await fetch(url, {
        method: 'PUT',
        headers: upload.headers,
        body: new Uint8Array(bytes),
      });
      if (!res.ok)
        throw new ApiClientError({
          code: 'internal_error',
          status: res.status,
          message: await res.text(),
        });
      return res;
    });
    await step('adminCompleteMediaUpload', '200', () =>
      admin.call('adminCompleteMediaUpload', {
        params: { id: upload.mediaId },
        body: {
          altText: { en: 'Sweep image', ar: 'صورة' },
          licenseStatus: 'confirmed',
          licenseSource: 'synthetic sweep image',
        },
      }),
    );
    await step('adminGetMedia', '200', () =>
      admin.call('adminGetMedia', { params: { id: upload.mediaId } }),
    );
    await step(
      'adminGetMedia',
      '404 unknown id',
      () => admin.call('adminGetMedia', { params: { id: nid(98) } }),
      { expectError: 404 },
    );
    await step('adminUpdateMedia', '200', () =>
      admin.call('adminUpdateMedia', {
        params: { id: upload.mediaId },
        body: { altText: { en: 'Sweep image 2', ar: 'صورة ٢' } },
      }),
    );
    await step('adminListMedia', '200', () => admin.call('adminListMedia', {}));
    await step('adminListMedia', '200 unused filter', () =>
      admin.call('adminListMedia', { query: { unused: 'true' } }),
    );
    await step(
      'getMedia',
      '200 bytes (admin, unpublished)',
      async () => {
        const res = await fetch(`${ORIGIN}/api/v1/media/${upload.mediaId}`, {
          headers: { Origin: 'http://localhost:4200' },
        });
        if (res.status === 404)
          throw new ApiClientError({
            code: 'not_found',
            status: 404,
            message: 'hidden from the public',
          });
        return res; // anything else means unpublished media leaked: reported as UNEXPECTED
      },
      { expectError: 404 },
    );
  }

  // patterns
  const body = article(
    [
      heading('materials', 2, 'Materials'),
      paragraph('intro', 'Sweep article body, long enough to read.'),
    ],
    1,
  );
  const created = await step('adminCreatePattern', '201', () =>
    admin.call('adminCreatePattern', {
      body: {
        slug: `sweep-pattern-${uid}`,
        locale: 'en',
        title: 'Sweep pattern',
        summary: 'Synthetic',
        coverMediaId: mediaId,
        categoryId: category?.id ?? categoryId ?? nid(0),
        tagIds: tag ? [tag.id] : [],
        difficulty: 'easy',
        designer: { name: 'Sweep', url: null },
        credits: [],
        protected: false,
        article: body,
      },
    }),
  );
  if (created) {
    await step('adminListPatterns', '200', () => admin.call('adminListPatterns', {}));
    await step('adminGetPattern', '200', () =>
      admin.call('adminGetPattern', { params: { id: created.id } }),
    );
    await step('adminValidateArticle', '200', () =>
      admin.call('adminValidateArticle', { body: { article: body } }),
    );
    const revised = article(
      [
        heading('materials', 2, 'Materials'),
        paragraph('intro', 'Sweep article body, revised and long enough.'),
      ],
      2,
    );
    const updated = await step('adminUpdatePattern', '200', () =>
      admin.call('adminUpdatePattern', {
        params: { id: created.id },
        body: { expectedRevision: 1, article: revised },
      }),
    );
    await step(
      'adminUpdatePattern',
      '409 stale revision',
      () =>
        admin.call('adminUpdatePattern', {
          params: { id: created.id },
          body: { expectedRevision: 1, title: 'stale' },
        }),
      { expectError: 409 },
    );
    await step('adminPublishPattern', '200', () =>
      admin.call('adminPublishPattern', {
        params: { id: created.id },
        body: { expectedRevision: updated?.article.revision ?? 2 },
      }),
    );
    await step('getPattern', '200 published (guest)', () =>
      guest.call('getPattern', { params: { id: created.id } }),
    );
    await step('adminSetFeaturedPatterns', '200', () =>
      admin.call('adminSetFeaturedPatterns', { body: { patternIds: [created.id] } }),
    );
    await step('adminGetSettings', '200', () => admin.call('adminGetSettings'));
    await step('adminUpdateSettings', '200', () =>
      admin.call('adminUpdateSettings', { body: { voiceReaderEnabled: true } }),
    );
    await step('adminUnpublishPattern', '200', () =>
      admin.call('adminUnpublishPattern', { params: { id: created.id } }),
    );
    await step(
      'adminSetFeaturedPatterns',
      '400 unpublished pattern',
      () => admin.call('adminSetFeaturedPatterns', { body: { patternIds: [created.id] } }),
      { expectError: 400 },
    );
    await step('adminSetFeaturedPatterns', '200 clear', () =>
      admin.call('adminSetFeaturedPatterns', { body: { patternIds: [] } }),
    );
    await step('adminArchivePattern', '200', () =>
      admin.call('adminArchivePattern', { params: { id: created.id } }),
    );
    await step(
      'getPattern',
      '404 archived (guest)',
      () => guest.call('getPattern', { params: { id: created.id } }),
      { expectError: 404 },
    );
    await step('adminDeletePattern', '200', () =>
      admin.call('adminDeletePattern', { params: { id: created.id } }),
    );
  }
  if (mediaId)
    await step('adminDeleteMedia', '200', () =>
      admin.call('adminDeleteMedia', { params: { id: mediaId } }),
    );
  if (category)
    await step('adminDeleteCategory', '200', () =>
      admin.call('adminDeleteCategory', { params: { id: category.id } }),
    );
  if (tag)
    await step('adminDeleteTag', '200', () =>
      admin.call('adminDeleteTag', { params: { id: tag.id } }),
    );

  // people (account facts only) and broadcasts
  const users = await step('adminListUsers', '200', () =>
    admin.call('adminListUsers', { query: { search: 'sweep' } }),
  );
  const sweepUser = users?.items.find((u) => u.email === reader.email);
  if (sweepUser) {
    await step('adminUpdateUserStatus', '200 suspend', () =>
      admin.call('adminUpdateUserStatus', {
        params: { id: sweepUser.id },
        body: { status: 'suspended' },
      }),
    );
    await step('adminUpdateUserStatus', '200 reactivate', () =>
      admin.call('adminUpdateUserStatus', {
        params: { id: sweepUser.id },
        body: { status: 'active' },
      }),
    );
  }
  await step('adminListAdmins', '200', () => admin.call('adminListAdmins'));
  const invited = await step('adminInviteAdmin', '201', () =>
    admin.call('adminInviteAdmin', {
      body: {
        email: `sweep-admin-${uid}@example.test`,
        displayName: 'Sweep Admin',
        role: 'analyst',
      },
    }),
  );
  if (invited)
    await step('adminUpdateAdmin', '200 disable', () =>
      admin.call('adminUpdateAdmin', { params: { id: invited.id }, body: { status: 'disabled' } }),
    );
  const broadcast = await step('adminCreateBroadcast', '201', () =>
    admin.call('adminCreateBroadcast', {
      body: {
        title: 'Sweep',
        body: 'Synthetic broadcast',
        audience: 'all',
        patternId: null,
        scheduledFor: new Date(Date.now() + 86_400_000).toISOString(),
      },
    }),
  );
  await step('adminListBroadcasts', '200', () => admin.call('adminListBroadcasts', {}));
  if (broadcast) {
    await step('adminCancelBroadcast', '200', () =>
      admin.call('adminCancelBroadcast', { params: { id: broadcast.id } }),
    );
    const sendable = await admin
      .call('adminCreateBroadcast', {
        body: {
          title: 'Sweep send',
          body: 'Synthetic send',
          audience: 'all',
          patternId: null,
          scheduledFor: null,
        },
      })
      .catch(() => undefined);
    if (sendable)
      await step('adminSendBroadcast', '200', () =>
        admin.call('adminSendBroadcast', { params: { id: sendable.id } }),
      );
  }

  // password change and back, then sign out
  const temp = `Sweep-${uid}-Temp-Pass-9`;
  await step(
    'adminChangePassword',
    '400 wrong current password',
    () =>
      admin.call('adminChangePassword', {
        body: { currentPassword: 'wrong-password-123', newPassword: temp },
      }),
    { expectError: 400 },
  );
  await step('adminChangePassword', '200', () =>
    admin.call('adminChangePassword', {
      body: { currentPassword: ADMIN.password, newPassword: temp },
    }),
  );
  const again = client('admin');
  await again
    .call('adminLogin', { body: { email: ADMIN.email, password: temp } })
    .catch(() => undefined);
  await again
    .call('adminChangePassword', { body: { currentPassword: temp, newPassword: ADMIN.password } })
    .catch(() => undefined);
  await step('adminLogout', '200', () => again.call('adminLogout'));
  await step('adminMe', '401 after logout', () => again.call('adminMe'), { expectError: 401 });
}

await main();
