import { describe, expect, it } from 'vitest';
import { uuid } from './ids.ts';
import {
  createKit,
  expectApiError,
  idOf,
  raw,
  errorCode,
  signInAdmin,
  signInDemo,
  type Kit,
} from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');

describe('admin pattern editing and publishing', () => {
  const newBody = (kit: Kit, overrides: Record<string, unknown> = {}) => {
    const source = kit.db.patterns.get(idOf('sweet-bunny', 'ar'));
    const category = [...kit.db.categories.keys()][0];
    if (!source || !category) throw new Error('fixtures missing');
    return {
      slug: 'prototype-new-pattern',
      locale: 'ar' as const,
      title: 'باترون جديد',
      summary: 'ملخص قصير',
      coverMediaId: source.coverMediaId,
      categoryId: category,
      tagIds: [],
      difficulty: 'easy' as const,
      designer: { name: 'Test', url: null },
      credits: [],
      protected: false,
      article: source.article,
      ...overrides,
    };
  };

  it('answers 409 revision_conflict with the current revision when expectedRevision is stale', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const stale = await raw(kit, 'adminUpdatePattern', {
      params: { id: ELLIE },
      body: { expectedRevision: 99, title: 'x' },
    });
    expect(stale.status).toBe(409);
    expect(errorCode(stale)).toBe('revision_conflict');
    expect(JSON.stringify(stale.body)).toContain('Current revision is 1');

    const current = await kit.client.call('adminGetPattern', { params: { id: ELLIE } });
    const next = { ...current.article, revision: 2 };
    const saved = await kit.client.call('adminUpdatePattern', {
      params: { id: ELLIE },
      body: { expectedRevision: 1, article: next },
    });
    expect(saved.article.revision).toBe(2);
    await expectApiError(
      kit.client.call('adminUpdatePattern', {
        params: { id: ELLIE },
        body: { expectedRevision: 1, title: 'late' },
      }),
      'revision_conflict',
      409,
    );
    await expectApiError(
      kit.client.call('adminUpdatePattern', {
        params: { id: ELLIE },
        body: { expectedRevision: 2, article: { ...next, revision: 7 } },
      }),
      'validation_failed',
      400,
    );
  });

  it('runs the whole flow: create draft, publish, public visibility, unpublish, delete', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const created = await kit.client.call('adminCreatePattern', { body: newBody(kit) });
    expect(created.status).toBe('draft');
    expect(created.article.revision).toBe(1);
    await expectApiError(
      kit.client.call('getPattern', { params: { id: created.id } }),
      'not_found',
      404,
    );
    await expectApiError(
      kit.client.call('adminCreatePattern', { body: newBody(kit) }),
      'conflict',
      409,
    );

    await signInDemo(kit);
    const unreadBefore = (await kit.client.call('getUnreadCount')).count;
    const published = await kit.client.call('adminPublishPattern', {
      params: { id: created.id },
      body: { expectedRevision: 1 },
    });
    expect(published.status).toBe('published');
    expect(published.publishedAt).not.toBeNull();
    expect((await kit.client.call('getPattern', { params: { id: created.id } })).title).toBe(
      'باترون جديد',
    );
    // A new Arabic pattern lands in the Arabic demo reader's inbox.
    expect((await kit.client.call('getUnreadCount')).count).toBe(unreadBefore + 1);
    await expectApiError(
      kit.client.call('adminPublishPattern', {
        params: { id: created.id },
        body: { expectedRevision: 1 },
      }),
      'conflict',
      409,
    );

    const back = await kit.client.call('adminUnpublishPattern', { params: { id: created.id } });
    expect(back.status).toBe('draft');
    await expectApiError(
      kit.client.call('getPattern', { params: { id: created.id } }),
      'not_found',
    );

    await signInAdmin(kit, 'owner');
    await kit.client.call('adminDeletePattern', { params: { id: created.id } });
    await expectApiError(
      kit.client.call('adminGetPattern', { params: { id: created.id } }),
      'not_found',
      404,
    );
  });

  it('refuses to publish without a cover or with a blocked licence (422), allows pending ones', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const noCover = await kit.client.call('adminCreatePattern', {
      body: newBody(kit, { slug: 'no-cover', coverMediaId: null }),
    });
    await expectApiError(
      kit.client.call('adminPublishPattern', {
        params: { id: noCover.id },
        body: { expectedRevision: 1 },
      }),
      'content_unsafe',
      422,
    );

    const blocked = [...kit.db.media.values()].find((m) => m.license.status === 'blocked');
    const pending = [...kit.db.media.values()].find(
      (m) => m.license.status === 'pending-confirmation',
    );
    expect(blocked && pending).toBeTruthy();
    const withBlocked = await kit.client.call('adminCreatePattern', {
      body: newBody(kit, { slug: 'blocked-cover', coverMediaId: blocked?.id }),
    });
    const refused = await raw(kit, 'adminPublishPattern', {
      params: { id: withBlocked.id },
      body: { expectedRevision: 1 },
    });
    expect(refused.status).toBe(422);
    expect(JSON.stringify(refused.body)).toContain('blocked');

    await kit.client.call('adminUpdatePattern', {
      params: { id: withBlocked.id },
      body: { expectedRevision: 1, coverMediaId: pending?.id ?? null },
    });
    const ok = await kit.client.call('adminPublishPattern', {
      params: { id: withBlocked.id },
      body: { expectedRevision: 1 },
    });
    expect(ok.status).toBe('published');
  });

  it('schedules a future publish and keeps it hidden until then', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const created = await kit.client.call('adminCreatePattern', {
      body: newBody(kit, { slug: 'scheduled-one' }),
    });
    const when = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const scheduled = await kit.client.call('adminPublishPattern', {
      params: { id: created.id },
      body: { expectedRevision: 1, scheduledFor: when },
    });
    expect(scheduled.status).toBe('scheduled');
    expect(scheduled.scheduledFor).toBe(when);
    await expectApiError(
      kit.client.call('getPattern', { params: { id: created.id } }),
      'not_found',
    );
  });

  it('validates references on create and update with 400 details', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const res = await raw(kit, 'adminCreatePattern', {
      body: newBody(kit, {
        categoryId: uuid(99998),
        tagIds: [uuid(99997)],
        coverMediaId: uuid(99996),
      }),
    });
    expect(res.status).toBe(400);
    const text = JSON.stringify(res.body);
    expect(text).toContain('categoryId');
    expect(text).toContain('tagIds.0');
    expect(text).toContain('coverMediaId');
  });

  it('validateArticle returns {valid, errors, article}', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const source = kit.db.patterns.get(ELLIE);
    const good = await kit.client.call('adminValidateArticle', {
      body: { article: source?.article },
    });
    expect(good.valid).toBe(true);
    expect(good.errors).toHaveLength(0);
    expect(good.article).not.toBeNull();

    const bad = await kit.client.call('adminValidateArticle', {
      body: {
        article: {
          schemaVersion: 1,
          revision: 1,
          content: { type: 'doc', content: [{ type: 'script' }] },
        },
      },
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.article).toBeNull();

    const image = source?.article.content.content.find((b) => b.type === 'image');
    if (image?.type !== 'image') throw new Error('no image');
    const unknownMedia = {
      ...source?.article,
      content: {
        type: 'doc',
        content: [{ ...image, attrs: { ...image.attrs, mediaId: uuid(99995) } }],
      },
    };
    const missing = await kit.client.call('adminValidateArticle', {
      body: { article: unknownMedia },
    });
    expect(missing.valid).toBe(false);
    expect(JSON.stringify(missing.errors)).toContain('mediaId');
  });

  it('adminListPatterns filters by status and searches', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    const drafts = await kit.client.call('adminListPatterns', { query: { status: 'draft' } });
    expect(drafts.items.every((p) => p.status === 'draft')).toBe(true);
    const scheduled = await kit.client.call('adminListPatterns', {
      query: { status: 'scheduled' },
    });
    expect(scheduled.total).toBe(1);
    const found = await kit.client.call('adminListPatterns', { query: { search: 'ellie' } });
    expect(found.total).toBe(2);
    expect(found.items[0]?.views).toBeGreaterThan(0);
  });
});
