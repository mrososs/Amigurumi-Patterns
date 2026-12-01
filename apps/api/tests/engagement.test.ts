import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDS, call, loginAdmin, registerReader, seed } from './helpers.ts';

let owner: string;
let editor: string;
let analyst: string;

beforeEach(async () => {
  await seed();
  owner = await loginAdmin('owner@example.test');
  editor = await loginAdmin('editor@example.test');
  analyst = await loginAdmin('analyst@example.test');
});

describe('notifications and broadcasts', () => {
  const broadcast = {
    title: 'Eid sale',
    body: 'New patterns this week',
    audience: 'all',
    patternId: null,
    scheduledFor: null,
  };

  it('fans a broadcast out to active readers, honouring audience and preferences, then marks it sent', async () => {
    const en = await registerReader(undefined, 'en');
    const ar = await registerReader(undefined, 'ar');
    const muted = await registerReader(undefined, 'en');
    await call('/me/notification-preferences', {
      method: 'PUT',
      token: muted.token,
      json: { newPatterns: true, reminders: true, announcements: false },
    });

    const created = await call<{ id: string; status: string }>('/admin/broadcasts', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: broadcast,
    });
    expect(created.body.status).toBe('draft');
    const sent = await call<{ status: string; sentAt: string }>(
      `/admin/broadcasts/${created.body.id}/send`,
      { method: 'POST', cookie: editor, admin: true },
    );
    expect(sent.body.status).toBe('sent');
    expect(sent.body.sentAt).toBeTruthy();

    expect(
      (await call<{ total: number }>('/me/notifications', { token: en.token })).body.total,
    ).toBe(1);
    expect(
      (await call<{ total: number }>('/me/notifications', { token: ar.token })).body.total,
    ).toBe(1);
    expect(
      (await call<{ total: number }>('/me/notifications', { token: muted.token })).body.total,
    ).toBe(0);

    expect(
      (
        await call(`/admin/broadcasts/${created.body.id}/send`, {
          method: 'POST',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(409); // never twice
    expect(
      (await call<{ items: unknown[] }>('/admin/broadcasts', { cookie: analyst })).body.items,
    ).toHaveLength(1);
  });

  it('targets one language and never reaches suspended readers', async () => {
    const en = await registerReader(undefined, 'en');
    const ar = await registerReader(undefined, 'ar');
    await env.DB.prepare("update users set status = 'suspended' where id = ?")
      .bind(en.userId)
      .run();
    const b = await call<{ id: string }>('/admin/broadcasts', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { ...broadcast, audience: 'ar' },
    });
    await call(`/admin/broadcasts/${b.body.id}/send`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(
      (await call<{ total: number }>('/me/notifications', { token: ar.token })).body.total,
    ).toBe(1);
    const n = await env.DB.prepare('select count(*) as n from notifications where user_id = ?')
      .bind(en.userId)
      .first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it('schedules, cancels and rejects past schedule times', async () => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const b = await call<{ id: string; status: string }>('/admin/broadcasts', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { ...broadcast, scheduledFor: future },
    });
    expect(b.body.status).toBe('scheduled');
    const cancelled = await call<{ status: string }>(`/admin/broadcasts/${b.body.id}/cancel`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(cancelled.body.status).toBe('cancelled');
    expect(
      (
        await call(`/admin/broadcasts/${b.body.id}/send`, {
          method: 'POST',
          cookie: editor,
          admin: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call('/admin/broadcasts', {
          method: 'POST',
          cookie: editor,
          admin: true,
          json: { ...broadcast, scheduledFor: '2000-01-01T00:00:00.000Z' },
        })
      ).status,
    ).toBe(400);
  });

  it('sends due scheduled broadcasts from the cron job exactly once', async () => {
    const reader = await registerReader(undefined, 'en');
    const b = await call<{ id: string }>('/admin/broadcasts', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: { ...broadcast, scheduledFor: new Date(Date.now() + 3_600_000).toISOString() },
    });
    await env.DB.prepare(
      "update broadcasts set scheduled_for = '2000-01-01T00:00:00.000Z' where id = ?",
    )
      .bind(b.body.id)
      .run();
    const { runScheduled } = await import('../src/services/scheduled.ts');
    await runScheduled(env);
    await runScheduled(env);
    expect(
      (await call<{ total: number }>('/me/notifications', { token: reader.token })).body.total,
    ).toBe(1);
  });

  it('lets a reader read, count and clear only their own notifications', async () => {
    const a = await registerReader(undefined, 'en');
    const b = await registerReader(undefined, 'en');
    const bc = await call<{ id: string }>('/admin/broadcasts', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: broadcast,
    });
    await call(`/admin/broadcasts/${bc.body.id}/send`, {
      method: 'POST',
      cookie: editor,
      admin: true,
    });
    expect(
      (await call<{ count: number }>('/me/notifications/unread-count', { token: a.token })).body
        .count,
    ).toBe(1);
    const inbox = await call<{ items: { id: string }[] }>('/me/notifications', { token: a.token });
    const id = inbox.body.items[0]?.id;
    expect(
      (await call(`/me/notifications/${id}/read`, { method: 'POST', token: b.token })).status,
    ).toBe(404);
    expect(
      (await call<{ count: number }>('/me/notifications/unread-count', { token: a.token })).body
        .count,
    ).toBe(1);
    expect(
      (await call(`/me/notifications/${id}/read`, { method: 'POST', token: a.token })).status,
    ).toBe(200);
    expect(
      (await call<{ count: number }>('/me/notifications/unread-count', { token: a.token })).body
        .count,
    ).toBe(0);
    await call('/me/notifications/read-all', { method: 'POST', token: b.token });
    expect(
      (await call<{ count: number }>('/me/notifications/unread-count', { token: b.token })).body
        .count,
    ).toBe(0);
  });

  it('stores only a hash of push tokens and caps devices per reader', async () => {
    const r = await registerReader();
    const token = 'fcm-synthetic-token-0123456789';
    expect(
      (
        await call('/me/devices', {
          method: 'PUT',
          token: r.token,
          json: { platform: 'android', token, locale: 'en' },
        })
      ).status,
    ).toBe(200);
    const row = await env.DB.prepare('select token_hash from devices where user_id = ?')
      .bind(r.userId)
      .first<{ token_hash: string }>();
    expect(row?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.token_hash).not.toContain(token);
    for (let i = 0; i < 12; i += 1) {
      await call('/me/devices', {
        method: 'PUT',
        token: r.token,
        json: { platform: 'android', token: `fcm-synthetic-token-${i}-0123456789`, locale: 'ar' },
      });
    }
    const n = await env.DB.prepare('select count(*) as n from devices where user_id = ?')
      .bind(r.userId)
      .first<{ n: number }>();
    expect(n?.n).toBe(10);
  });
});

describe('analytics', () => {
  const event = (over: Record<string, unknown> = {}) => ({
    name: 'pattern_open',
    occurredAt: new Date().toISOString(),
    anonymousId: '0197a1f0-0000-7000-8000-0000000000a1',
    sessionId: '0197a1f0-0000-7000-8000-0000000000b1',
    locale: 'en',
    patternId: IDS.published,
    ...over,
  });

  it('collapses duplicate events so retries cannot inflate counts', async () => {
    const one = event();
    expect(
      (await call('/analytics/events', { method: 'POST', json: { events: [one, one, one] } }))
        .status,
    ).toBe(202);
    expect(
      (await call('/analytics/events', { method: 'POST', json: { events: [one] } })).status,
    ).toBe(202); // client retry
    const rows = await env.DB.prepare('select count(*) as n from analytics_events').first<{
      n: number;
    }>();
    expect(rows?.n).toBe(1);
    const views = await env.DB.prepare('select view_count as n from patterns where id = ?')
      .bind(IDS.published)
      .first<{ n: number }>();
    expect(views?.n).toBe(1);
  });

  it('aggregates into an overview with no fabricated numbers', async () => {
    const empty = await call<{
      isSampleData: boolean;
      totals: { patternOpens: number; averageCompletionRate: number };
      daily: unknown[];
    }>('/admin/analytics/overview?range=7d', { cookie: analyst });
    expect(empty.body.isSampleData).toBe(false);
    expect(empty.body.totals.patternOpens).toBe(0);
    expect(empty.body.daily).toHaveLength(7);

    const a = '0197a1f0-0000-7000-8000-0000000000a2';
    const stamp = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    await call('/analytics/events', {
      method: 'POST',
      json: {
        events: [
          event({ occurredAt: stamp(1) }),
          event({
            occurredAt: stamp(2),
            anonymousId: a,
            sessionId: '0197a1f0-0000-7000-8000-0000000000b2',
            locale: 'ar',
          }),
          event({ name: 'pattern_complete', occurredAt: stamp(3) }),
          event({
            name: 'ad_impression',
            occurredAt: stamp(4),
            patternId: undefined,
            props: { slot: 'home' },
          }),
        ],
      },
    });
    const res = await call<{
      totals: {
        patternOpens: number;
        completions: number;
        activeUsers: number;
        averageCompletionRate: number;
      };
      topPatterns: { patternId: string; opens: number }[];
      languageSplit: { ar: number; en: number };
    }>('/admin/analytics/overview?range=30d', { cookie: owner });
    expect(res.body.totals).toMatchObject({
      patternOpens: 2,
      completions: 1,
      activeUsers: 2,
      averageCompletionRate: 0.5,
    });
    expect(res.body.topPatterns[0]).toMatchObject({ patternId: IDS.published, opens: 2 });
    expect(res.body.languageSplit).toEqual({ ar: 0.5, en: 0.5 });
  });

  it('rejects free text and nested props, unknown events and oversized batches', async () => {
    expect(
      (
        await call('/analytics/events', {
          method: 'POST',
          json: { events: [event({ props: { note: { text: 'private' } } })] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/analytics/events', {
          method: 'POST',
          json: { events: [event({ props: { query: 'x'.repeat(65) } })] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/analytics/events', {
          method: 'POST',
          json: { events: [event({ name: 'note_created' })] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/analytics/events', {
          method: 'POST',
          json: { events: [event({ userId: 'u1' })] },
        })
      ).status,
    ).toBe(400); // no user ids
    expect(
      (
        await call('/analytics/events', {
          method: 'POST',
          json: {
            events: Array.from({ length: 51 }, (_, i) =>
              event({ sessionId: `0197a1f0-0000-7000-8000-${String(i).padStart(12, '0')}` }),
            ),
          },
        })
      ).status,
    ).toBe(400);
  });

  it('drops stale and future-dated events silently', async () => {
    const old = event({ occurredAt: new Date(Date.now() - 30 * 86_400_000).toISOString() });
    const future = event({ occurredAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(
      (await call('/analytics/events', { method: 'POST', json: { events: [old, future] } })).status,
    ).toBe(202);
    expect(
      (await env.DB.prepare('select count(*) as n from analytics_events').first<{ n: number }>())
        ?.n,
    ).toBe(0);
  });

  it('contains no user identifiers or revenue columns', async () => {
    const cols = (
      await env.DB.prepare("select name from pragma_table_info('analytics_events')").all<{
        name: string;
      }>()
    ).results.map((c) => c.name);
    expect(cols.join(',')).not.toMatch(/user_id|email|revenue|earnings|amount/);
  });
});

describe('advertising settings', () => {
  const placement = {
    slot: 'explore-grid',
    provider: 'admob',
    format: 'native',
    adUnitId: 'ca-app-pub-3940256099942544/2247696110',
    testMode: true,
    enabled: true,
    everyNth: 6,
    reservedHeight: 120,
  };

  it('publishes only enabled placements to the app, with test mode visible', async () => {
    const created = await call<{ id: string }>('/admin/ads/placements', {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: placement,
    });
    expect(created.status).toBe(201);
    expect(
      (
        await call('/admin/ads/placements', {
          method: 'POST',
          cookie: owner,
          admin: true,
          json: placement,
        })
      ).status,
    ).toBe(409); // one per slot
    const cfg = await call<{ items: { slot: string; testMode: boolean }[]; isSampleData: boolean }>(
      '/config/ads',
    );
    expect(cfg.body.items.map((p) => p.slot)).toEqual(['explore-grid']);
    expect(cfg.body.items[0]?.testMode).toBe(true);
    expect(cfg.body.isSampleData).toBe(false);
    await call(`/admin/ads/placements/${created.body.id}`, {
      method: 'PUT',
      cookie: owner,
      admin: true,
      json: { ...placement, enabled: false },
    });
    expect((await call<{ items: unknown[] }>('/config/ads')).body.items).toEqual([]);
    expect(
      (await call<{ items: unknown[] }>('/admin/ads/placements', { cookie: analyst })).body.items,
    ).toHaveLength(2);
  });

  it('validates the placement', async () => {
    expect(
      (
        await call('/admin/ads/placements', {
          method: 'POST',
          cookie: owner,
          admin: true,
          json: { ...placement, slot: 'popup', adUnitId: '' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call('/admin/ads/placements', {
          method: 'POST',
          cookie: owner,
          admin: true,
          json: { ...placement, everyNth: 1 },
        })
      ).status,
    ).toBe(400);
  });
});
