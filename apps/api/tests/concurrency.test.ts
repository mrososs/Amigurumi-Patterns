import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { article, paragraph } from '@amigurumi/article-schema';
import { uuidv7 } from '../src/utils/ids.ts';
import {
  GOOD_PASSWORD,
  IDS,
  call,
  loginAdmin,
  registerReader,
  seed,
  uniqueEmail,
} from './helpers.ts';

/**
 * Controlled concurrency tests: N identical requests fired at once against the real app and a real D1.
 * Each asserts the invariant that matters (exactly one winner, no 5xx, no duplicate side effects), not timing.
 */
let editor: string;

beforeEach(async () => {
  await seed();
  editor = await loginAdmin('editor@example.test');
});

const burst = <T>(n: number, fn: (i: number) => Promise<T>) =>
  Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const count = (statuses: number[]) =>
  statuses.reduce<Record<number, number>>((m, s) => ({ ...m, [s]: (m[s] ?? 0) + 1 }), {});

async function draft(slug: string): Promise<string> {
  const res = await call<{ id: string }>('/admin/patterns', {
    method: 'POST',
    cookie: editor,
    admin: true,
    json: {
      slug,
      locale: 'en',
      title: 'Race',
      summary: 's',
      coverMediaId: IDS.mediaCover,
      categoryId: IDS.catAnimals,
      tagIds: [],
      difficulty: 'easy',
      designer: { name: 'D', url: null },
      credits: [],
      protected: true,
      article: article([paragraph('a', 'start')], 1),
    },
  });
  return res.body.id;
}

describe('article editing', () => {
  it('N simultaneous saves of the same revision: exactly one wins, the rest get a clean 409', async () => {
    const id = await draft('race-edit');
    const results = await burst(10, (i) =>
      call<{ error?: { code: string } }>(`/admin/patterns/${id}`, {
        method: 'PATCH',
        cookie: editor,
        admin: true,
        json: { expectedRevision: 1, article: article([paragraph('a', `editor ${i}`)], 2) },
      }),
    );
    const statuses = results.map((r) => r.status);
    expect(count(statuses)).toEqual({ 200: 1, 409: 9 });
    expect(
      results
        .filter((r) => r.status === 409)
        .every((r) => r.body.error?.code === 'revision_conflict'),
    ).toBe(true);

    const state = await env.DB.prepare('select revision from pattern_articles where pattern_id = ?')
      .bind(id)
      .first<{ revision: number }>();
    expect(state?.revision).toBe(2);
    const history = await env.DB.prepare(
      'select revision from pattern_article_revisions where pattern_id = ? order by revision',
    )
      .bind(id)
      .all<{ revision: number }>();
    expect(history.results.map((r) => r.revision)).toEqual([1, 2]); // no duplicate or skipped revisions
  });

  it('two editors saving different revisions in sequence both succeed (no false conflicts)', async () => {
    const id = await draft('seq-edit');
    expect(
      (
        await call(`/admin/patterns/${id}`, {
          method: 'PATCH',
          cookie: editor,
          admin: true,
          json: { expectedRevision: 1, article: article([paragraph('a', 'one')], 2) },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(`/admin/patterns/${id}`, {
          method: 'PATCH',
          cookie: editor,
          admin: true,
          json: { expectedRevision: 2, article: article([paragraph('a', 'two')], 3) },
        })
      ).status,
    ).toBe(200);
  });
});

describe('publishing', () => {
  it('N simultaneous publishes notify each reader exactly once and leave one consistent state', async () => {
    const readers = await Promise.all([
      registerReader(undefined, 'en'),
      registerReader(undefined, 'en'),
      registerReader(undefined, 'en'),
    ]);
    const id = await draft('race-publish');
    const results = await burst(6, () =>
      call(`/admin/patterns/${id}/publish`, {
        method: 'POST',
        cookie: editor,
        admin: true,
        json: { expectedRevision: 1 },
      }),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    for (const r of readers) {
      const inbox = await call<{ total: number }>('/me/notifications', { token: r.token });
      expect(inbox.body.total).toBe(1);
    }
    expect((await call(`/patterns/${id}`)).status).toBe(200);
    const deliveries = await env.DB.prepare(
      "select count(*) as n from notification_deliveries where channel = 'in-app'",
    ).first<{ n: number }>();
    expect(deliveries?.n).toBe(1);
  });

  it('the cron job and a manual publish of the same scheduled pattern notify once', async () => {
    const reader = await registerReader(undefined, 'en');
    const id = await draft('race-cron');
    await call(`/admin/patterns/${id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, scheduledFor: new Date(Date.now() + 3_600_000).toISOString() },
    });
    await env.DB.prepare(
      "update patterns set scheduled_for = '2000-01-01T00:00:00.000Z' where id = ?",
    )
      .bind(id)
      .run();
    const { runScheduled } = await import('../src/services/scheduled.ts');
    await Promise.all([runScheduled(env), runScheduled(env), runScheduled(env)]);
    expect(
      (await call<{ total: number }>('/me/notifications', { token: reader.token })).body.total,
    ).toBe(1);
  });
});

describe('authentication', () => {
  it('N simultaneous registrations of one email: one account, the rest 409, never a 5xx', async () => {
    const email = uniqueEmail();
    const results = await burst(4, (i) =>
      call('/auth/register', {
        method: 'POST',
        ip: `10.55.0.${i}`,
        json: {
          email,
          password: GOOD_PASSWORD,
          displayName: 'Race',
          locale: 'en',
          acceptedTerms: true,
        },
      }),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.some((s) => s >= 500)).toBe(false);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409).length + 1).toBe(statuses.length);
    expect(
      (
        await env.DB.prepare('select count(*) as n from users where email = ?')
          .bind(email.toLowerCase())
          .first<{ n: number }>()
      )?.n,
    ).toBe(1);
  });

  it('N simultaneous refreshes with one token: one succeeds, the others get 409 and the session survives', async () => {
    const reader = await registerReader();
    const results = await burst(6, () =>
      call<{ accessToken?: string }>('/auth/refresh', {
        method: 'POST',
        json: { refreshToken: reader.refreshToken },
      }),
    );
    const statuses = results.map((r) => r.status);
    expect(count(statuses)).toEqual({ 200: 1, 409: 5 });
    const winner = results.find((r) => r.status === 200);
    expect((await call('/me', { token: winner?.body.accessToken ?? '' })).status).toBe(200); // nobody was signed out
  });

  it('N simultaneous logins of one account all succeed independently (separate sessions)', async () => {
    const reader = await registerReader();
    const results = await burst(5, (i) =>
      call('/auth/login', {
        method: 'POST',
        ip: `10.56.0.${i}`,
        json: { email: reader.email, password: GOOD_PASSWORD },
      }),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const sessions = await call<{ items: unknown[] }>('/me/sessions', { token: reader.token });
    expect(sessions.body.items).toHaveLength(6);
  });
});

describe('reader data', () => {
  it('N simultaneous favourite PUTs are idempotent: all 200, one row', async () => {
    const reader = await registerReader();
    const results = await burst(10, () =>
      call(`/me/favorites/${IDS.published}`, { method: 'PUT', token: reader.token }),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(
      (
        await env.DB.prepare('select count(*) as n from favorites where user_id = ?')
          .bind(reader.userId)
          .first<{ n: number }>()
      )?.n,
    ).toBe(1);
  });

  it('N simultaneous PUTs of the same note id converge to one row owned by that reader', async () => {
    const reader = await registerReader();
    const noteId = uuidv7();
    const anchor = {
      blockId: 'b_intro___',
      start: 0,
      end: 6,
      quote: 'Cotton',
      prefix: '',
      suffix: ' yarn',
      articleRevision: 1,
    };
    const results = await burst(8, (i) =>
      call(`/me/notes/${noteId}`, {
        method: 'PUT',
        token: reader.token,
        json: { patternId: IDS.published, anchor, body: `edit ${i}`, color: 'yellow' },
      }),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(
      (
        await env.DB.prepare('select count(*) as n from sticky_notes where id = ?')
          .bind(noteId)
          .first<{ n: number }>()
      )?.n,
    ).toBe(1);
  });

  it('a second reader racing to claim someone else’s note id never overwrites it', async () => {
    const alice = await registerReader();
    const bob = await registerReader();
    const noteId = uuidv7();
    const anchor = {
      blockId: 'b_intro___',
      start: 0,
      end: 6,
      quote: 'Cotton',
      prefix: '',
      suffix: ' yarn',
      articleRevision: 1,
    };
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor, body: 'ALICE', color: 'blue' },
    });
    await burst(8, (i) =>
      call(`/me/notes/${noteId}`, {
        method: 'PUT',
        token: i % 2 ? bob.token : alice.token,
        json: { patternId: IDS.published, anchor, body: i % 2 ? 'BOB' : 'ALICE', color: 'blue' },
      }),
    );
    const row = await env.DB.prepare('select body, user_id from sticky_notes where id = ?')
      .bind(noteId)
      .first<{ body: string; user_id: string }>();
    expect(row?.user_id).toBe(alice.userId);
    expect(row?.body).toBe('ALICE');
  });

  it('N simultaneous identical analytics events count once', async () => {
    const event = {
      name: 'pattern_open',
      occurredAt: new Date().toISOString(),
      anonymousId: IDS.owner,
      sessionId: IDS.editor,
      locale: 'en',
      patternId: IDS.published,
    };
    const results = await burst(10, (i) =>
      call('/analytics/events', { method: 'POST', ip: `10.57.0.${i}`, json: { events: [event] } }),
    );
    expect(results.every((r) => r.status === 202)).toBe(true);
    expect(
      (await env.DB.prepare('select count(*) as n from analytics_events').first<{ n: number }>())
        ?.n,
    ).toBe(1);
    expect(
      (
        await env.DB.prepare('select view_count as n from patterns where id = ?')
          .bind(IDS.published)
          .first<{ n: number }>()
      )?.n,
    ).toBe(1);
  });
});
