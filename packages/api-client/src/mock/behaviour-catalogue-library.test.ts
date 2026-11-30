import { describe, expect, it } from 'vitest';
import { parseArticle } from '@amigurumi/article-schema';
import { MOCK_IDS, uuid } from './ids.ts';
import { createKit, expectApiError, idOf, registerReader, signInDemo } from './testkit.ts';

describe('catalogue', () => {
  it('paginates with the envelope {items,page,pageSize,total,hasMore}', async () => {
    const kit = createKit();
    const first = await kit.client.call('listPatterns', { query: { locale: 'en', pageSize: 5 } });
    expect(first.items).toHaveLength(5);
    expect(first.page).toBe(1);
    expect(first.pageSize).toBe(5);
    expect(first.total).toBeGreaterThanOrEqual(12);
    expect(first.hasMore).toBe(true);
    const last = await kit.client.call('listPatterns', {
      query: { locale: 'en', pageSize: 5, page: Math.ceil(first.total / 5) },
    });
    expect(last.hasMore).toBe(false);
    const beyond = await kit.client.call('listPatterns', {
      query: { locale: 'en', pageSize: 5, page: 99 },
    });
    expect(beyond.items).toHaveLength(0);
  });

  it('filters by locale, category, tag and difficulty and sorts', async () => {
    const kit = createKit();
    const ar = await kit.client.call('listPatterns', { query: { locale: 'ar', pageSize: 50 } });
    expect(ar.items.every((p) => p.locale === 'ar' && p.status === 'published')).toBe(true);
    const categories = await kit.client.call('listCategories');
    const baskets = categories.items.find((c) => (c as { slug: string }).slug === 'baskets') as {
      id: string;
      patternCount: number;
    };
    const inCategory = await kit.client.call('listPatterns', {
      query: { categoryId: baskets.id, pageSize: 50 },
    });
    expect(inCategory.total).toBe(baskets.patternCount);
    const beginner = await kit.client.call('listPatterns', {
      query: { difficulty: 'beginner', pageSize: 50 },
    });
    expect(beginner.items.every((p) => p.difficulty === 'beginner')).toBe(true);
    const byTitle = await kit.client.call('listPatterns', {
      query: { locale: 'en', sort: 'title', pageSize: 50 },
    });
    const titles = byTitle.items.map((p) => p.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('hides drafts, scheduled and archived patterns from public routes', async () => {
    const kit = createKit();
    const hidden = kit.db.patterns.values();
    for (const p of hidden) {
      if (p.status === 'published') continue;
      await expectApiError(
        kit.client.call('getPattern', { params: { id: p.id } }),
        'not_found',
        404,
      );
    }
    const all = await kit.client.call('listPatterns', { query: { pageSize: 50 } });
    expect(all.items.every((p) => p.status === 'published')).toBe(true);
  });

  it('getPattern returns the article, the media map and a parseable article', async () => {
    const kit = createKit();
    const detail = await kit.client.call('getPattern', {
      params: { id: MOCK_IDS.longArabicPattern },
    });
    expect(() => parseArticle(detail.article)).not.toThrow();
    expect(detail.article.content.content.length).toBeGreaterThanOrEqual(40);
    expect(Object.keys(detail.media).length).toBeGreaterThan(0);
    expect(detail.cover?.variants[0]?.url).toContain('/photos/');
  });

  it('searches Arabic and English, folding alef and yeh variants', async () => {
    const kit = createKit();
    const ar = await kit.client.call('searchPatterns', { query: { q: 'فيلة', locale: 'ar' } });
    expect(ar.items.some((p) => p.id === MOCK_IDS.longArabicPattern)).toBe(true);
    const folded = await kit.client.call('searchPatterns', { query: { q: 'ايلي' } });
    expect(folded.items.some((p) => p.id === MOCK_IDS.longArabicPattern)).toBe(true);
    const en = await kit.client.call('searchPatterns', { query: { q: 'Elephant', locale: 'en' } });
    expect(en.items.map((p) => p.id)).toContain(MOCK_IDS.longEnglishPattern);
    const none = await kit.client.call('searchPatterns', { query: { q: 'zzzzqqq' } });
    expect(none.total).toBe(0);
  });

  it('the home feed is filtered by locale', async () => {
    const kit = createKit();
    const feed = await kit.client.call('getHomeFeed', { query: { locale: 'en' } });
    expect(feed.newest.every((p) => p.locale === 'en')).toBe(true);
    expect(feed.featured.length).toBeGreaterThan(0);
    expect(feed.categories.length).toBeGreaterThanOrEqual(6);
  });
});

describe('library: favourites, progress, preferences', () => {
  it('add and remove favourites are idempotent', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const target = idOf('lamb-basket', 'en');
    const first = await kit.client.call('addFavorite', { params: { patternId: target } });
    const second = await kit.client.call('addFavorite', { params: { patternId: target } });
    expect(second.createdAt).toBe(first.createdAt);
    const list = await kit.client.call('listFavorites', { query: { pageSize: 50 } });
    expect(list.items.filter((i) => i.favorite.patternId === target)).toHaveLength(1);
    await kit.client.call('removeFavorite', { params: { patternId: target } });
    await kit.client.call('removeFavorite', { params: { patternId: target } });
    const after = await kit.client.call('listFavorites', { query: { pageSize: 50 } });
    expect(after.items.some((i) => i.favorite.patternId === target)).toBe(false);
  });

  it('refuses to favourite a draft or an unknown pattern with 404', async () => {
    const kit = createKit();
    await signInDemo(kit);
    await expectApiError(
      kit.client.call('addFavorite', { params: { patternId: idOf('colourwork-cushion', 'en') } }),
      'not_found',
      404,
    );
    await expectApiError(
      kit.client.call('addFavorite', { params: { patternId: uuid(99999) } }),
      'not_found',
    );
  });

  it('favourites are private to each reader', async () => {
    const kit = createKit();
    await registerReader(kit);
    expect((await kit.client.call('listFavorites')).total).toBe(0);
  });

  it('puts and gets reading progress and tracks completion', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const target = idOf('two-little-cars', 'en');
    await expectApiError(
      kit.client.call('getProgress', { params: { patternId: target } }),
      'not_found',
      404,
    );
    const saved = await kit.client.call('putProgress', {
      params: { patternId: target },
      body: { scrollRatio: 0.4, blockId: null, articleRevision: 1 },
    });
    expect(saved.completedAt).toBeNull();
    const read = await kit.client.call('getProgress', { params: { patternId: target } });
    expect(read.scrollRatio).toBe(0.4);

    const done = await kit.client.call('putProgress', {
      params: { patternId: target },
      body: { scrollRatio: 1, blockId: null, articleRevision: 1, completed: true },
    });
    expect(done.completedAt).not.toBeNull();
    const completed = await kit.client.call('listProgress', {
      query: { state: 'completed', pageSize: 50 },
    });
    expect(completed.items.some((i) => i.progress.patternId === target)).toBe(true);
    const inProgress = await kit.client.call('listProgress', {
      query: { state: 'in-progress', pageSize: 50 },
    });
    expect(inProgress.items.some((i) => i.progress.patternId === target)).toBe(false);

    const again = await kit.client.call('putProgress', {
      params: { patternId: target },
      body: { scrollRatio: 0.2, blockId: null, articleRevision: 1 },
    });
    expect(again.completedAt).toBe(done.completedAt);
    const reopened = await kit.client.call('putProgress', {
      params: { patternId: target },
      body: { scrollRatio: 0.2, blockId: null, articleRevision: 1, completed: false },
    });
    expect(reopened.completedAt).toBeNull();
  });

  it('merges reading preferences', async () => {
    const kit = createKit();
    await signInDemo(kit);
    const before = await kit.client.call('getReadingPreferences');
    expect(before.theme).toBe('sepia');
    const after = await kit.client.call('updateReadingPreferences', { body: { fontSize: 24 } });
    expect(after.fontSize).toBe(24);
    expect(after.theme).toBe('sepia');
    await registerReader(kit);
    expect((await kit.client.call('getReadingPreferences')).theme).toBe('system');
  });
});
