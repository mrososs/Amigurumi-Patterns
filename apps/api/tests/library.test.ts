import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '../src/utils/ids.ts';
import { IDS, call, loginAdmin, registerReader, seed, type Session } from './helpers.ts';

const anchor = (blockId = 'b_intro____') => ({
  blockId,
  start: 0,
  end: 6,
  quote: 'Cotton',
  prefix: '',
  suffix: ' yarn, a 2.5 mm hook',
  articleRevision: 1,
});

let alice: Session;
let bob: Session;

beforeEach(async () => {
  await seed();
  alice = await registerReader();
  bob = await registerReader();
});

describe('guests versus readers', () => {
  it('requires authentication for every personal endpoint', async () => {
    for (const [method, path] of [
      ['GET', '/me/favorites'],
      ['PUT', `/me/favorites/${IDS.published}`],
      ['GET', '/me/progress'],
      ['PUT', `/me/progress/${IDS.published}`],
      ['GET', '/me/highlights'],
      ['GET', '/me/notes'],
      ['GET', '/me/reminders'],
      ['GET', '/me/notifications'],
      ['GET', '/me/reading-preferences'],
    ] as const) {
      const res = await call(path, { method, json: method === 'PUT' ? {} : undefined });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it('lets guests read published patterns without an account', async () => {
    expect((await call(`/patterns/${IDS.published}`)).status).toBe(200);
  });
});

describe('favorites', () => {
  it('saves, lists and removes favourites per reader', async () => {
    const saved = await call(`/me/favorites/${IDS.published}`, {
      method: 'PUT',
      token: alice.token,
    });
    expect(saved.status).toBe(200);
    await call(`/me/favorites/${IDS.published}`, { method: 'PUT', token: alice.token }); // idempotent
    const list = await call<{ items: { pattern: { id: string } }[]; total: number }>(
      '/me/favorites',
      { token: alice.token },
    );
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]?.pattern.id).toBe(IDS.published);
    expect((await call<{ total: number }>('/me/favorites', { token: bob.token })).body.total).toBe(
      0,
    );
    expect(
      (await call(`/me/favorites/${IDS.published}`, { method: 'DELETE', token: alice.token }))
        .status,
    ).toBe(200);
    expect(
      (await call<{ total: number }>('/me/favorites', { token: alice.token })).body.total,
    ).toBe(0);
  });

  it('cannot favourite a draft', async () => {
    expect(
      (await call(`/me/favorites/${IDS.draft}`, { method: 'PUT', token: alice.token })).status,
    ).toBe(404);
  });

  it('hides a favourite once its pattern is unpublished', async () => {
    await call(`/me/favorites/${IDS.published}`, { method: 'PUT', token: alice.token });
    const cookie = await loginAdmin('editor@example.test');
    await call(`/admin/patterns/${IDS.published}/unpublish`, {
      method: 'POST',
      cookie,
      admin: true,
    });
    expect(
      (await call<{ total: number }>('/me/favorites', { token: alice.token })).body.total,
    ).toBe(0);
  });
});

describe('reading progress', () => {
  it('saves position, completes, and restores it', async () => {
    const put = await call<{ scrollRatio: number; completedAt: string | null }>(
      `/me/progress/${IDS.published}`,
      {
        method: 'PUT',
        token: alice.token,
        json: { scrollRatio: 0.42, blockId: 'b_head_____', articleRevision: 1 },
      },
    );
    expect(put.status).toBe(200);
    expect(put.body.completedAt).toBeNull();
    const done = await call<{ completedAt: string | null }>(`/me/progress/${IDS.published}`, {
      method: 'PUT',
      token: alice.token,
      json: { scrollRatio: 1, blockId: null, articleRevision: 1, completed: true },
    });
    expect(done.body.completedAt).not.toBeNull();
    const keep = await call<{ completedAt: string | null }>(`/me/progress/${IDS.published}`, {
      method: 'PUT',
      token: alice.token,
      json: { scrollRatio: 0.5, blockId: null, articleRevision: 1 },
    });
    expect(keep.body.completedAt).toBe(done.body.completedAt); // omitted flag keeps completion
    const got = await call<{ scrollRatio: number }>(`/me/progress/${IDS.published}`, {
      token: alice.token,
    });
    expect(got.body.scrollRatio).toBe(0.5);
    const listed = await call<{ items: unknown[] }>('/me/progress?state=completed', {
      token: alice.token,
    });
    expect(listed.body.items).toHaveLength(1);
    expect((await call(`/me/progress/${IDS.published}`, { token: bob.token })).status).toBe(404);
  });

  it('counts a completion once per reader', async () => {
    for (let i = 0; i < 3; i += 1) {
      await call(`/me/progress/${IDS.published}`, {
        method: 'PUT',
        token: alice.token,
        json: { scrollRatio: 1, blockId: null, articleRevision: 1, completed: true },
      });
    }
    const row = await env.DB.prepare('select completion_count as n from patterns where id = ?')
      .bind(IDS.published)
      .first<{ n: number }>();
    expect(row?.n).toBe(1);
  });

  it('rejects out-of-range values', async () => {
    const res = await call(`/me/progress/${IDS.published}`, {
      method: 'PUT',
      token: alice.token,
      json: { scrollRatio: 1.5, blockId: null, articleRevision: 1 },
    });
    expect(res.status).toBe(400);
  });
});

describe('reading preferences', () => {
  it('returns defaults, then persists partial updates per reader', async () => {
    const def = await call<{ theme: string; fontSize: number }>('/me/reading-preferences', {
      token: alice.token,
    });
    expect(def.body).toMatchObject({ theme: 'system', fontSize: 19 });
    await call('/me/reading-preferences', {
      method: 'PATCH',
      token: alice.token,
      json: { theme: 'sepia', fontSize: 22 },
    });
    const next = await call<{ theme: string; fontSize: number; lineSpacing: string }>(
      '/me/reading-preferences',
      { token: alice.token },
    );
    expect(next.body).toMatchObject({ theme: 'sepia', fontSize: 22, lineSpacing: 'normal' });
    expect(
      (await call<{ theme: string }>('/me/reading-preferences', { token: bob.token })).body.theme,
    ).toBe('system');
    expect(
      (
        await call('/me/reading-preferences', {
          method: 'PATCH',
          token: alice.token,
          json: { fontSize: 99 },
        })
      ).status,
    ).toBe(400);
  });
});

describe('private annotations: cross-user isolation', () => {
  it('stores and returns a reader’s own notes and highlights', async () => {
    const noteId = uuidv7();
    const put = await call<{ body: string }>(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: {
        patternId: IDS.published,
        anchor: anchor(),
        body: 'Use 2.0 mm hook here',
        color: 'yellow',
      },
    });
    expect(put.status).toBe(200);
    const hlId = uuidv7();
    expect(
      (
        await call(`/me/highlights/${hlId}`, {
          method: 'PUT',
          token: alice.token,
          json: { patternId: IDS.published, anchor: anchor(), color: 'pink' },
        })
      ).status,
    ).toBe(200);
    expect(
      (await call<{ items: unknown[] }>('/me/notes', { token: alice.token })).body.items,
    ).toHaveLength(1);
    expect(
      (
        await call<{ items: unknown[] }>(`/me/highlights?patternId=${IDS.published}`, {
          token: alice.token,
        })
      ).body.items,
    ).toHaveLength(1);
  });

  it('never shows one reader’s notes or highlights to another', async () => {
    const noteId = uuidv7();
    const hlId = uuidv7();
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: {
        patternId: IDS.published,
        anchor: anchor(),
        body: 'PRIVATE-ALICE-NOTE',
        color: 'blue',
      },
    });
    await call(`/me/highlights/${hlId}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), color: 'lilac' },
    });

    const bobNotes = await call<{ items: unknown[] }>('/me/notes', { token: bob.token });
    const bobHl = await call<{ items: unknown[] }>('/me/highlights', { token: bob.token });
    expect(bobNotes.body.items).toEqual([]);
    expect(bobHl.body.items).toEqual([]);
    expect(JSON.stringify(bobNotes.body)).not.toContain('PRIVATE-ALICE-NOTE');
  });

  it('answers 404 (not 403) when another reader targets a foreign id, and does not change the data', async () => {
    const noteId = uuidv7();
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), body: 'ALICE', color: 'blue' },
    });

    const overwrite = await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: bob.token,
      json: { patternId: IDS.published, anchor: anchor(), body: 'HIJACKED', color: 'pink' },
    });
    const del = await call(`/me/notes/${noteId}`, { method: 'DELETE', token: bob.token });
    expect(overwrite.status).toBe(404);
    expect(del.status).toBe(404);
    const row = await env.DB.prepare('select body, user_id from sticky_notes where id = ?')
      .bind(noteId)
      .first<{ body: string; user_id: string }>();
    expect(row).toEqual({ body: 'ALICE', user_id: alice.userId });

    const hl = uuidv7();
    await call(`/me/highlights/${hl}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), color: 'blue' },
    });
    expect(
      (await call(`/me/highlights/${hl}`, { method: 'DELETE', token: bob.token })).status,
    ).toBe(404);
    expect(
      (
        await call(`/me/highlights/${hl}`, {
          method: 'PUT',
          token: bob.token,
          json: { patternId: IDS.published, anchor: anchor(), color: 'pink' },
        })
      ).status,
    ).toBe(404);
  });

  it('is invisible to every administrator role and every admin route', async () => {
    const noteId = uuidv7();
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: {
        patternId: IDS.published,
        anchor: anchor(),
        body: 'PRIVATE-ALICE-NOTE',
        color: 'blue',
      },
    });
    await call(`/me/favorites/${IDS.published}`, { method: 'PUT', token: alice.token });

    for (const role of [
      'owner@example.test',
      'editor@example.test',
      'analyst@example.test',
    ] as const) {
      const cookie = await loginAdmin(role);
      for (const path of [
        '/admin/users',
        '/admin/patterns',
        '/admin/analytics/overview',
        '/admin/broadcasts',
      ]) {
        const res = await call(path, { cookie });
        if (res.status === 200)
          expect(JSON.stringify(res.body), `${role} ${path}`).not.toContain('PRIVATE-ALICE-NOTE');
      }
      expect((await call(`/me/notes`, { cookie })).status).toBe(401);
      expect((await call(`/admin/notes`, { cookie })).status).toBe(404);
    }
    const users = await call<{ items: Record<string, unknown>[] }>('/admin/users', {
      cookie: await loginAdmin('owner@example.test'),
    });
    const aliceView = users.body.items.find((u) => u.id === alice.userId);
    expect(Object.keys(aliceView ?? {}).sort()).toEqual(
      [
        'completedPatterns',
        'createdAt',
        'displayName',
        'email',
        'id',
        'lastActiveAt',
        'locale',
        'status',
      ].sort(),
    );
  });

  it('keeps a reader’s notes when a pattern is unpublished and refuses to delete the pattern', async () => {
    const noteId = uuidv7();
    await call(`/me/notes/${noteId}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), body: 'KEEP ME', color: 'blue' },
    });
    const cookie = await loginAdmin('owner@example.test');
    await call(`/admin/patterns/${IDS.published}/unpublish`, {
      method: 'POST',
      cookie,
      admin: true,
    });
    const del = await call(`/admin/patterns/${IDS.published}`, {
      method: 'DELETE',
      cookie,
      admin: true,
    });
    expect(del.status).toBe(409);
    const row = await env.DB.prepare('select body from sticky_notes where id = ?')
      .bind(noteId)
      .first<{ body: string }>();
    expect(row?.body).toBe('KEEP ME');
    // The notes list stays intact so the reader can still see them as "location unavailable".
    expect(
      (await call<{ items: unknown[] }>('/me/notes', { token: alice.token })).body.items,
    ).toHaveLength(1);
  });

  it('validates annotation payloads', async () => {
    const id = uuidv7();
    const bad = await call(`/me/notes/${id}`, {
      method: 'PUT',
      token: alice.token,
      json: {
        patternId: IDS.published,
        anchor: { ...anchor(), end: 99 },
        body: 'x',
        color: 'yellow',
      },
    });
    expect(bad.status).toBe(400);
    const long = await call(`/me/notes/${id}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), body: 'x'.repeat(2001), color: 'yellow' },
    });
    expect(long.status).toBe(400);
    const draft = await call(`/me/notes/${id}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.draft, anchor: anchor(), body: 'x', color: 'yellow' },
    });
    expect(draft.status).toBe(404);
  });

  it('stores note text verbatim and never executes it (XSS payloads stay plain text)', async () => {
    const id = uuidv7();
    const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const res = await call<{ body: string }>(`/me/notes/${id}`, {
      method: 'PUT',
      token: alice.token,
      json: { patternId: IDS.published, anchor: anchor(), body: payload, color: 'yellow' },
    });
    expect(res.body.body).toBe(payload);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('reminders', () => {
  const reminder = {
    patternId: null,
    title: 'Crochet time',
    time: '20:30',
    repeat: 'daily',
    weekdays: [],
    date: null,
    timezone: 'Asia/Riyadh',
    enabled: true,
  };

  it('creates, updates, lists and deletes only own reminders', async () => {
    const created = await call<{ id: string }>('/me/reminders', {
      method: 'POST',
      token: alice.token,
      json: reminder,
    });
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect(
      (await call(`/me/reminders/${id}`, { method: 'PUT', token: bob.token, json: reminder }))
        .status,
    ).toBe(404);
    expect((await call(`/me/reminders/${id}`, { method: 'DELETE', token: bob.token })).status).toBe(
      404,
    );
    expect(
      (
        await call(`/me/reminders/${id}`, {
          method: 'PUT',
          token: alice.token,
          json: { ...reminder, time: '21:00' },
        })
      ).status,
    ).toBe(200);
    expect(
      (await call<{ items: { time: string }[] }>('/me/reminders', { token: alice.token })).body
        .items[0]?.time,
    ).toBe('21:00');
    expect(
      (await call<{ items: unknown[] }>('/me/reminders', { token: bob.token })).body.items,
    ).toEqual([]);
    expect(
      (await call(`/me/reminders/${id}`, { method: 'DELETE', token: alice.token })).status,
    ).toBe(200);
  });

  it('applies the contract’s validation (weekly needs weekdays)', async () => {
    expect(
      (
        await call('/me/reminders', {
          method: 'POST',
          token: alice.token,
          json: { ...reminder, repeat: 'weekly' },
        })
      ).status,
    ).toBe(400);
  });
});
