import { describe, expect, it } from 'vitest';
import { MOCK_CREDENTIALS } from './fixtures/readers.ts';
import { MOCK_IDS, uuid } from './ids.ts';
import { createKit, expectApiError, idOf, raw, signInAdmin, signInDemo } from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');

describe('analytics ingest', () => {
  const event = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    occurredAt: new Date().toISOString(),
    anonymousId: uuid(7001),
    sessionId: uuid(7002),
    locale: 'ar',
    ...extra,
  });

  it('accepts a valid batch, stores every event and updates aggregate counters', async () => {
    const kit = createKit();
    const before = kit.db.patterns.get(ELLIE)?.views ?? 0;
    const res = await raw(kit, 'ingestAnalytics', {
      body: {
        events: [
          event('app_open'),
          event('pattern_open', { patternId: ELLIE, props: { source: 'home', position: 2 } }),
          event('pattern_complete', { patternId: ELLIE }),
        ],
      },
    });
    expect(res.status).toBe(202);
    expect(kit.db.analyticsEvents).toHaveLength(3);
    expect(kit.db.patterns.get(ELLIE)?.views).toBe(before + 1);
  });

  it('rejects unknown events, free text and oversized batches instead of ignoring them', async () => {
    const kit = createKit();
    const bad = await raw(kit, 'ingestAnalytics', { body: { events: [event('note_text_typed')] } });
    expect(bad.status).toBe(400);
    const text = await raw(kit, 'ingestAnalytics', {
      body: { events: [event('search_performed', { props: { q: 'x'.repeat(200) } })] },
    });
    expect(text.status).toBe(400);
    const tooMany = await raw(kit, 'ingestAnalytics', {
      body: { events: Array.from({ length: 51 }, () => event('app_open')) },
    });
    expect(tooMany.status).toBe(400);
    expect(kit.db.analyticsEvents).toHaveLength(0);
  });

  it("shows today's received opens in the sample overview, which stays labelled as sample data", async () => {
    const kit = createKit();
    await signInAdmin(kit, 'analyst');
    const base = await kit.client.call('adminAnalyticsOverview', { query: { range: '7d' } });
    await raw(kit, 'ingestAnalytics', {
      body: { events: [event('pattern_open', { patternId: ELLIE })] },
    });
    const after = await kit.client.call('adminAnalyticsOverview', { query: { range: '7d' } });
    expect(after.isSampleData).toBe(true);
    expect(after.totals.patternOpens).toBe(base.totals.patternOpens + 1);
  });
});

describe('administrator session and roles', () => {
  it('has no admin session until adminLogin; adminMe and /admin routes answer 401 before it', async () => {
    const kit = createKit();
    await expectApiError(kit.client.call('adminMe'), 'unauthenticated', 401);
    await expectApiError(kit.client.call('adminListPatterns'), 'unauthenticated', 401);
    await signInAdmin(kit);
    expect((await kit.client.call('adminMe')).admin.email).toBe('owner@amigurumi.test');
    await kit.client.call('adminLogout');
    await expectApiError(kit.client.call('adminMe'), 'unauthenticated', 401);
  });

  it('rejects a wrong admin password and a disabled administrator', async () => {
    const kit = createKit();
    await expectApiError(
      kit.client.call('adminLogin', {
        body: { email: 'owner@amigurumi.test', password: 'not-the-password' },
      }),
      'unauthenticated',
      401,
    );
    await signInAdmin(kit);
    await kit.client.call('adminUpdateAdmin', {
      params: { id: MOCK_IDS.analyst },
      body: { status: 'disabled' },
    });
    await kit.client.call('adminLogout');
    await expectApiError(
      kit.client.call('adminLogin', { body: { ...MOCK_CREDENTIALS.admins.analyst } }),
      'forbidden',
      403,
    );
  });

  it('refuses to demote or disable the last owner', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    await expectApiError(
      kit.client.call('adminUpdateAdmin', {
        params: { id: MOCK_IDS.owner },
        body: { role: 'editor' },
      }),
      'conflict',
      409,
    );
  });

  it('enforces roles with 403', async () => {
    const analyst = createKit();
    await signInAdmin(analyst, 'analyst');
    expect((await analyst.client.call('adminListPatterns')).items.length).toBeGreaterThan(0);
    await expectApiError(
      analyst.client.call('adminCreateTag', {
        body: { slug: 'x-tag', name: { ar: 'س', en: 'X' } },
      }),
      'forbidden',
      403,
    );
    await expectApiError(analyst.client.call('adminListAdmins'), 'forbidden', 403);
    expect(
      (await analyst.client.call('adminAnalyticsOverview', { query: { range: '30d' } })).range,
    ).toBe('30d');

    const editor = createKit();
    await signInAdmin(editor, 'editor');
    await expectApiError(
      editor.client.call('adminDeletePattern', { params: { id: ELLIE } }),
      'forbidden',
      403,
    );
    await expectApiError(editor.client.call('adminAnalyticsOverview'), 'forbidden', 403);
    await expectApiError(
      editor.client.call('adminUpdateUserStatus', {
        params: { id: MOCK_IDS.demoUser },
        body: { status: 'suspended' },
      }),
      'forbidden',
      403,
    );
    expect((await editor.client.call('adminListUsers')).total).toBeGreaterThan(20);
  });

  it('keeps reader tokens out of admin routes and the admin session out of reader routes', async () => {
    const kit = createKit();
    await signInDemo(kit);
    expect(
      (await raw(kit, 'adminListPatterns', { accessToken: kit.client.tokens.get()?.accessToken }))
        .status,
    ).toBe(401);
    const other = createKit();
    await signInAdmin(other);
    expect((await raw(other, 'getMe')).status).toBe(401);
  });

  it('admin user views expose account facts only, never private reading content', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    const page = await kit.client.call('adminListUsers', { query: { pageSize: 100 } });
    expect(page.total).toBe(26);
    const text = JSON.stringify(page);
    for (const secret of ['anchor', 'quote', 'أحتاج خيطاً', 'scrollRatio', 'password']) {
      expect(text).not.toContain(secret);
    }
    const demo = page.items.find((u) => u.id === MOCK_IDS.demoUser);
    expect(demo?.completedPatterns).toBe(3);
    const suspended = await kit.client.call('adminListUsers', { query: { status: 'suspended' } });
    expect(suspended.total).toBe(2);
    const search = await kit.client.call('adminListUsers', { query: { search: 'hannah' } });
    expect(search.total).toBe(1);
  });
});
