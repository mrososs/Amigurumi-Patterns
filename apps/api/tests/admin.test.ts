import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { article, heading, paragraph } from '@amigurumi/article-schema';
import { IDS, call, loginAdmin, registerReader, seed } from './helpers.ts';

interface Admin {
  id: string;
  status: string;
  title: string;
  article: { revision: number };
  slug: string;
  scheduledFor: string | null;
}
interface ErrorBody {
  error: { code: string; details?: { path: string; message: string }[] };
}

const newPattern = (overrides: Record<string, unknown> = {}) => ({
  slug: 'new-fox',
  locale: 'en',
  title: 'Little Fox',
  summary: 'A clever little fox.',
  coverMediaId: IDS.mediaCover,
  categoryId: IDS.catAnimals,
  tagIds: [IDS.tagBeginner],
  difficulty: 'easy',
  designer: { name: 'Synthetic Designer', url: null },
  credits: [{ label: 'Synthetic', url: null }],
  protected: true,
  article: article([heading('hello', 2, 'Hello'), paragraph('body', 'Chain 20 and join.')], 1),
  ...overrides,
});

let owner: string;
let editor: string;
let analyst: string;

beforeEach(async () => {
  await seed();
  owner = await loginAdmin('owner@example.test');
  editor = await loginAdmin('editor@example.test');
  analyst = await loginAdmin('analyst@example.test');
});

describe('role-based authorization', () => {
  it('lets every role read but only editors and owners write', async () => {
    expect((await call('/admin/patterns', { cookie: analyst })).status).toBe(200);
    const asAnalyst = await call('/admin/patterns', {
      method: 'POST',
      cookie: analyst,
      admin: true,
      json: newPattern(),
    });
    expect(asAnalyst.status).toBe(403);
    const asEditor = await call('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern(),
    });
    expect(asEditor.status).toBe(201);
  });

  it('restricts deletion, users, admins, ads to owners and analytics to analysts/owners', async () => {
    expect(
      (
        await call(`/admin/patterns/${IDS.draft}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(403);
    expect((await call('/admin/users', { cookie: editor })).status).toBe(200);
    expect((await call('/admin/admins', { cookie: editor })).status).toBe(403);
    expect((await call('/admin/analytics/overview', { cookie: editor })).status).toBe(403);
    expect((await call('/admin/analytics/overview', { cookie: analyst })).status).toBe(200);
    expect((await call('/admin/analytics/overview', { cookie: owner })).status).toBe(200);
    const ad = {
      slot: 'explore-grid',
      provider: 'admob',
      format: 'native',
      adUnitId: 'ca-app-pub-3940256099942544/2247696110',
      testMode: true,
      enabled: true,
      everyNth: 6,
      reservedHeight: 120,
    };
    expect(
      (
        await call('/admin/ads/placements', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: ad,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('/admin/ads/placements', {
          method: 'POST',
          cookie: owner,
          admin: true,
          json: ad,
        })
      ).status,
    ).toBe(201);
  });

  it('requires the CSRF header and an allowed Origin on every state-changing admin request', async () => {
    const body = newPattern({ slug: 'csrf-test' });
    expect(
      (await call('/admin/patterns', { method: 'POST', cookie: editor, json: body })).status,
    ).toBe(403);
    const evil = await call('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      headers: { 'x-amigurumi-client': 'admin', origin: 'https://evil.example' },
      json: body,
    });
    expect(evil.status).toBe(403);
    expect(
      (await call('/admin/patterns', { method: 'POST', cookie: editor, admin: true, json: body }))
        .status,
    ).toBe(201);
  });

  it('applies a role change on the very next request', async () => {
    const before = await call('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern({ slug: 'before' }),
    });
    expect(before.status).toBe(201);
    await env.DB.prepare(
      "update admin_users set role = 'analyst' where email = 'editor@example.test'",
    ).run();
    const after = await call('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern({ slug: 'after' }),
    });
    expect(after.status).toBe(403);
    await env.DB.prepare(
      "update admin_users set status = 'disabled' where email = 'editor@example.test'",
    ).run();
    expect((await call('/admin/patterns', { cookie: editor })).status).toBe(401);
  });
});

describe('creating and validating articles', () => {
  it('creates a draft that is invisible to the public', async () => {
    const res = await call<Admin>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern(),
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('draft');
    expect((await call(`/patterns/${res.body.id}`)).status).toBe(404);
    expect((await call('/patterns?pageSize=50')).body).toMatchObject({ total: 2 });
  });

  it.each([
    ['unknown node type', { type: 'rawHtml', html: '<script>alert(1)</script>' }],
    [
      'script link',
      {
        type: 'paragraph',
        attrs: { id: 'b_xssxssxss' },
        content: [
          {
            type: 'text',
            text: 'x',
            marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
          },
        ],
      },
    ],
    [
      'event-handler attribute',
      {
        type: 'paragraph',
        attrs: { id: 'b_xssxssxss', onclick: 'alert(1)' },
        content: [{ type: 'text', text: 'x' }],
      },
    ],
    [
      'image with a raw src',
      {
        type: 'image',
        attrs: {
          id: 'b_xssxssxss',
          mediaId: IDS.mediaCover,
          alt: 'x',
          src: 'https://evil.example/x.png',
        },
      },
    ],
  ])('rejects %s in an article (XSS defence)', async (_name, node) => {
    const bad = newPattern({
      slug: 'xss',
      article: { schemaVersion: 1, revision: 1, content: { type: 'doc', content: [node] } },
    });
    const res = await call<ErrorBody>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: bad,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
  });

  it('rejects duplicate block ids, wrong starting revision, unknown category/tag/media and duplicate slugs', async () => {
    const dup = newPattern({
      slug: 'dup-ids',
      article: article([paragraph('same', 'a'), paragraph('same', 'b')]),
    });
    expect(
      (await call('/admin/patterns', { method: 'POST', cookie: editor, admin: true, json: dup }))
        .status,
    ).toBe(400);
    const rev2 = newPattern({ slug: 'rev2', article: article([paragraph('a', 'a')], 2) });
    expect(
      (await call('/admin/patterns', { method: 'POST', cookie: editor, admin: true, json: rev2 }))
        .status,
    ).toBe(400);
    const missing = '0197a1f0-0000-7000-8000-0000000000ee';
    expect(
      (
        await call('/admin/patterns', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: newPattern({ slug: 'c1', categoryId: missing }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/admin/patterns', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: newPattern({ slug: 'c2', tagIds: [missing] }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/admin/patterns', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: newPattern({ slug: 'c3', coverMediaId: missing }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/admin/patterns', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: newPattern({ slug: 'sleepy-bunny' }),
        })
      ).status,
    ).toBe(409);
  });

  it('rejects mass assignment of server-controlled fields', async () => {
    const res = await call('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: newPattern({
        slug: 'mass',
        status: 'published',
        createdByAdminId: IDS.owner,
        viewCount: 999999,
      }),
    });
    expect(res.status).toBe(400);
  });

  it('validates an article without saving it', async () => {
    const ok = await call<{ valid: boolean }>('/admin/articles/validate', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { article: article([paragraph('a', 'ok')]) },
    });
    expect(ok.body.valid).toBe(true);
    const bad = await call<{ valid: boolean; errors: unknown[] }>('/admin/articles/validate', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { article: { nope: true } },
    });
    expect(bad.body.valid).toBe(false);
    expect(bad.body.errors.length).toBeGreaterThan(0);
  });
});

describe('optimistic concurrency and revision history', () => {
  async function create(): Promise<Admin> {
    return (
      await call<Admin>('/admin/patterns', {
        method: 'POST',
        cookie: editor,
        admin: true,
        json: newPattern(),
      })
    ).body;
  }

  it('saves a new revision only when expectedRevision matches', async () => {
    const p = await create();
    const next = article(
      [heading('hello', 2, 'Hello'), paragraph('body', 'Chain 22 and join.')],
      2,
    );
    const ok = await call<Admin>(`/admin/patterns/${p.id}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, article: next },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.article.revision).toBe(2);

    const stale = await call<ErrorBody>(`/admin/patterns/${p.id}`, {
      method: 'PATCH',
      cookie: owner,
      admin: true,
      json: { expectedRevision: 1, title: 'Overwrite' },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('revision_conflict');
    expect(stale.body.error.details?.[0]).toEqual({ path: 'revision', message: '2' });
    expect((await call<Admin>(`/admin/patterns/${p.id}`, { cookie: owner })).body.title).toBe(
      'Little Fox',
    );
  });

  it('requires article.revision to be expectedRevision + 1', async () => {
    const p = await create();
    const skip = await call(`/admin/patterns/${p.id}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, article: article([paragraph('a', 'x')], 5) },
    });
    expect(skip.status).toBe(400);
  });

  it('allows metadata-only edits without bumping the article revision', async () => {
    const p = await create();
    const res = await call<Admin>(`/admin/patterns/${p.id}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, title: 'Renamed Fox', tagIds: [IDS.tagGift, IDS.tagBeginner] },
    });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Renamed Fox');
    expect(res.body.article.revision).toBe(1);
  });

  it('keeps at most 30 revisions of history', async () => {
    const p = await create();
    for (let rev = 2; rev <= 34; rev += 1) {
      const res = await call(`/admin/patterns/${p.id}`, {
        method: 'PATCH',
        cookie: editor,
        admin: true,
        json: {
          expectedRevision: rev - 1,
          article: article([paragraph('a', `Version ${rev}`)], rev),
        },
      });
      expect(res.status, `rev ${rev}`).toBe(200);
    }
    const count = await env.DB.prepare(
      'select count(*) as n, min(revision) as lo, max(revision) as hi from pattern_article_revisions where pattern_id = ?',
    )
      .bind(p.id)
      .first<{ n: number; lo: number; hi: number }>();
    expect(count).toEqual({ n: 30, lo: 5, hi: 34 });
  });

  it('indexes updated text for search immediately', async () => {
    const p = await create();
    await call(`/admin/patterns/${p.id}`, {
      method: 'PATCH',
      cookie: editor,
      admin: true,
      json: {
        expectedRevision: 1,
        article: article([paragraph('a', 'Work a zigzagwhisker edge')], 2),
      },
    });
    await call(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 2 },
    });
    expect(
      (await call<{ items: unknown[] }>('/patterns/search?q=zigzagwhisker')).body.items,
    ).toHaveLength(1);
  });
});

describe('publishing', () => {
  async function draft(overrides: Record<string, unknown> = {}): Promise<Admin> {
    return (
      await call<Admin>('/admin/patterns', {
        method: 'POST',
        cookie: editor,
        admin: true,
        json: newPattern(overrides),
      })
    ).body;
  }

  it('publishes, makes the pattern public, and notifies matching readers once', async () => {
    const en = await registerReader(undefined, 'en');
    const ar = await registerReader(undefined, 'ar');
    const p = await draft();
    const pub = await call<Admin>(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(pub.status).toBe(200);
    expect(pub.body.status).toBe('published');
    expect((await call(`/patterns/${p.id}`)).status).toBe(200);

    const enInbox = await call<{ items: { kind: string; patternId: string }[] }>(
      '/me/notifications',
      { token: en.token },
    );
    expect(enInbox.body.items).toHaveLength(1);
    expect(enInbox.body.items[0]).toMatchObject({ kind: 'new-pattern', patternId: p.id });
    expect(
      (await call<{ items: unknown[] }>('/me/notifications', { token: ar.token })).body.items,
    ).toEqual([]); // English pattern, Arabic reader

    await call(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(
      (await call<{ items: unknown[] }>('/me/notifications', { token: en.token })).body.items,
    ).toHaveLength(1); // not notified twice
    const deliveries = await env.DB.prepare(
      'select channel, status from notification_deliveries order by channel',
    ).all<{ channel: string; status: string }>();
    expect(deliveries.results).toEqual([
      { channel: 'dry-run', status: 'skipped' },
      { channel: 'in-app', status: 'sent' },
    ]);
  });

  it('respects a reader’s notification preferences', async () => {
    const quiet = await registerReader(undefined, 'en');
    await call('/me/notification-preferences', {
      method: 'PUT',
      token: quiet.token,
      json: { newPatterns: false, reminders: true, announcements: true },
    });
    const p = await draft();
    await call(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(
      (await call<{ items: unknown[] }>('/me/notifications', { token: quiet.token })).body.items,
    ).toEqual([]);
  });

  it('refuses to publish without a cover or summary', async () => {
    const p = await draft({ slug: 'no-cover', coverMediaId: null, summary: '' });
    const res = await call<ErrorBody>(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1 },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('content_unsafe');
    expect(res.body.error.details?.map((d) => d.path).sort()).toEqual(['coverMediaId', 'summary']);
    expect((await call(`/patterns/${p.id}`)).status).toBe(404);
  });

  it('in production, refuses media whose licence is not confirmed', async () => {
    const prod = { ...env, ENVIRONMENT: 'production' };
    const { createApp } = await import('../src/app.ts');
    const app = createApp();
    const p = await draft({ slug: 'licence', coverMediaId: IDS.mediaDraft });
    const send = (e: typeof env) =>
      app.request(
        `http://localhost:8787/api/v1/admin/patterns/${p.id}/publish`,
        {
          method: 'POST',
          headers: {
            cookie: editor,
            'content-type': 'application/json',
            'x-amigurumi-client': 'admin',
            origin: 'http://localhost:4200',
            'cf-connecting-ip': '10.9.9.9',
          },
          body: JSON.stringify({ expectedRevision: 1 }),
        },
        e,
      );
    const blocked = await send(prod);
    expect(blocked.status).toBe(422);
    expect(JSON.stringify(await blocked.json())).toContain('pending-confirmation');
    await env.DB.prepare("update media_assets set license_status = 'confirmed' where id = ?")
      .bind(IDS.mediaDraft)
      .run();
    expect((await send(prod)).status).toBe(200);
  });

  it('schedules for the future and the cron job publishes it exactly once', async () => {
    const reader = await registerReader(undefined, 'en');
    const p = await draft({ slug: 'later' });
    const when = new Date(Date.now() + 3_600_000).toISOString();
    const scheduled = await call<Admin>(`/admin/patterns/${p.id}/publish`, {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { expectedRevision: 1, scheduledFor: when },
    });
    expect(scheduled.body.status).toBe('scheduled');
    expect((await call(`/patterns/${p.id}`)).status).toBe(404);

    const { runScheduled } = await import('../src/services/scheduled.ts');
    await runScheduled(env);
    expect((await call(`/patterns/${p.id}`)).status).toBe(404); // not due yet

    await env.DB.prepare(
      "update patterns set scheduled_for = '2000-01-01T00:00:00.000Z' where id = ?",
    )
      .bind(p.id)
      .run();
    await runScheduled(env);
    await runScheduled(env);
    expect((await call(`/patterns/${p.id}`)).status).toBe(200);
    expect(
      (await call<{ items: unknown[] }>('/me/notifications', { token: reader.token })).body.items,
    ).toHaveLength(1);
  });

  it('deletes drafts (owner only) and audits every administrative action', async () => {
    const p = await draft({ slug: 'to-delete' });
    expect(
      (await call(`/admin/patterns/${p.id}`, { method: 'DELETE', cookie: owner, admin: true }))
        .status,
    ).toBe(200);
    expect((await call(`/admin/patterns/${p.id}`, { cookie: owner })).status).toBe(404);
    const log = await env.DB.prepare(
      'select action, detail_json from audit_logs order by created_at',
    ).all<{ action: string; detail_json: string }>();
    const actions = log.results.map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(['admin.login', 'pattern.create', 'pattern.delete']),
    );
    expect(JSON.stringify(log.results)).not.toMatch(/Synthetic-Admin-Pass|password|Chain 20/i);
  });
});

describe('categories and tags', () => {
  it('creates, updates and guards deletion of categories', async () => {
    const created = await call<{ id: string }>('/admin/categories', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: {
        slug: 'dolls',
        name: { ar: 'دمى', en: 'Dolls' },
        description: null,
        coverMediaId: null,
        sortOrder: 3,
      },
    });
    expect(created.status).toBe(201);
    expect(
      (
        await call('/admin/categories', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: {
            slug: 'dolls',
            name: { ar: 'دمى', en: 'Dolls' },
            description: null,
            coverMediaId: null,
            sortOrder: 3,
          },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(`/admin/categories/${created.body.id}`, {
          method: 'PUT',
          cookie: editor,
          admin: true,
          json: {
            slug: 'dolls',
            name: { ar: 'دمى', en: 'Dolls!' },
            description: { ar: 'و', en: 'x' },
            coverMediaId: null,
            sortOrder: 4,
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(`/admin/categories/${IDS.catAnimals}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(`/admin/categories/${created.body.id}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(200);
  });

  it('manages tags', async () => {
    const created = await call<{ id: string }>('/admin/tags', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { slug: 'quick', name: { ar: 'سريع', en: 'Quick' } },
    });
    expect(created.status).toBe(201);
    expect(
      (
        await call(`/admin/tags/${created.body.id}`, {
          method: 'PUT',
          cookie: editor,
          admin: true,
          json: { slug: 'quick', name: { ar: 'سريع', en: 'Quick make' } },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(`/admin/tags/${created.body.id}`, {
          method: 'DELETE',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(200);
    expect((await call('/tags')).status).toBe(200);
  });
});

describe('user and administrator management', () => {
  it('suspends a reader and revokes every device immediately', async () => {
    const reader = await registerReader();
    const res = await call<{ status: string }>(`/admin/users/${reader.userId}/status`, {
      method: 'PATCH',
      cookie: owner,
      admin: true,
      json: { status: 'suspended' },
    });
    expect(res.body.status).toBe('suspended');
    expect((await call('/me', { token: reader.token })).status).toBe(401);
    const back = await call(`/admin/users/${reader.userId}/status`, {
      method: 'PATCH',
      cookie: owner,
      admin: true,
      json: { status: 'active' },
    });
    expect(back.status).toBe(200);
  });

  it('searches and filters users', async () => {
    const reader = await registerReader('findme@example.test', 'ar');
    const hit = await call<{ items: { id: string }[] }>('/admin/users?search=findme&locale=ar', {
      cookie: owner,
    });
    expect(hit.body.items.map((u) => u.id)).toEqual([reader.userId]);
    expect(
      (await call<{ items: unknown[] }>('/admin/users?search=findme&locale=en', { cookie: owner }))
        .body.items,
    ).toEqual([]);
  });

  it('invites administrators, never leaves the platform without an owner', async () => {
    const invited = await call<{ id: string; role: string }>('/admin/admins', {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: { email: 'new@example.test', displayName: 'New Editor', role: 'editor' },
    });
    expect(invited.status).toBe(201);
    expect(
      (
        await call('/admin/admins', {
          method: 'POST',
          cookie: owner,
          admin: true,
          json: { email: 'NEW@example.test', displayName: 'Dup', role: 'editor' },
        })
      ).status,
    ).toBe(409);
    const ownerRow = await env.DB.prepare("select id from admin_users where role = 'owner'").first<{
      id: string;
    }>();
    const demote = await call(`/admin/admins/${ownerRow?.id}`, {
      method: 'PATCH',
      cookie: owner,
      admin: true,
      json: { role: 'editor' },
    });
    expect(demote.status).toBe(409);
  });
});
