import { beforeEach, describe, expect, it } from 'vitest';
import { IDS, call, loginAdmin, seed } from './helpers.ts';

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
interface Summary {
  id: string;
  slug: string;
  status: string;
  title: string;
  locale: string;
}

beforeEach(async () => {
  await seed();
});

describe('public catalogue visibility', () => {
  it('lists only published patterns; drafts and scheduled items never appear', async () => {
    const res = await call<Page<Summary>>('/patterns');
    expect(res.status).toBe(200);
    const slugs = res.body.items.map((p) => p.slug);
    expect(slugs).not.toContain('secret-draft');
    expect(slugs).not.toContain('coming-soon');
    expect(res.body.items.every((p) => p.status === 'published')).toBe(true);
    expect(res.body.total).toBe(2);
  });

  it('answers 404 for draft and scheduled pattern details, exactly like a missing id', async () => {
    const draft = await call(`/patterns/${IDS.draft}`);
    const scheduled = await call(`/patterns/${IDS.scheduled}`);
    const missing = await call('/patterns/0197a1f0-0000-7000-8000-0000000000ff');
    expect(draft.status).toBe(404);
    expect(scheduled.status).toBe(404);
    expect(draft.body).toMatchObject({ error: { code: 'not_found' } });
    expect(JSON.stringify(draft.body).replace(/req_\w+/, '')).toBe(
      JSON.stringify(missing.body).replace(/req_\w+/, ''),
    );
  });

  it('never leaks drafts through search, home, categories, tags or counts', async () => {
    expect((await call<Page<Summary>>('/patterns/search?q=Secret')).body.items).toEqual([]);
    expect((await call<Page<Summary>>('/patterns/search?q=Coming')).body.items).toEqual([]);
    const home = await call<{ featured: Summary[]; newest: Summary[]; popular: Summary[] }>(
      '/home',
    );
    for (const list of [home.body.featured, home.body.newest, home.body.popular]) {
      expect(list.map((p) => p.slug)).not.toContain('secret-draft');
    }
    const cats = await call<{ items: { slug: string; patternCount: number }[] }>('/categories');
    expect(cats.body.items.find((c) => c.slug === 'baskets')?.patternCount).toBe(0); // its only patterns are draft/scheduled
    expect(cats.body.items.find((c) => c.slug === 'animals')?.patternCount).toBe(2);
    const tags = await call<{ items: { slug: string; patternCount: number }[] }>('/tags');
    expect(tags.body.items.find((t) => t.slug === 'beginner-friendly')?.patternCount).toBe(2);
  });

  it('returns the full article, resolved media and the category for a published pattern', async () => {
    const res = await call<{
      article: { revision: number; content: { content: { type: string }[] } };
      media: Record<string, { variants: { url: string }[] }>;
      category: { slug: string };
      tags: unknown[];
      cover: { id: string } | null;
    }>(`/patterns/${IDS.published}`);
    expect(res.status).toBe(200);
    expect(res.body.article.revision).toBe(1);
    expect(res.body.article.content.content.length).toBeGreaterThan(2);
    expect(res.body.category.slug).toBe('animals');
    expect(res.body.tags).toHaveLength(2);
    expect(res.body.cover?.id).toBe(IDS.mediaCover);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(res.headers.get('etag')).toBeTruthy();
  });

  it('becomes invisible again the moment an editor unpublishes it', async () => {
    const cookie = await loginAdmin('editor@example.test');
    expect((await call(`/patterns/${IDS.published}`)).status).toBe(200);
    const res = await call(`/admin/patterns/${IDS.published}/unpublish`, {
      method: 'POST',
      cookie,
      admin: true,
    });
    expect(res.status).toBe(200);
    expect((await call(`/patterns/${IDS.published}`)).status).toBe(404);
    expect((await call<Page<Summary>>('/patterns')).body.items.map((p) => p.slug)).not.toContain(
      'sleepy-bunny',
    );
  });
});

describe('filtering, search and pagination', () => {
  it('filters by locale, category, tag and difficulty', async () => {
    const ar = await call<Page<Summary>>('/patterns?locale=ar');
    expect(ar.body.items.map((p) => p.slug)).toEqual(['arnab-nayem']);
    const byCat = await call<Page<Summary>>(`/patterns?categoryId=${IDS.catAnimals}`);
    expect(byCat.body.total).toBe(2);
    const byTag = await call<Page<Summary>>(`/patterns?tagId=${IDS.tagGift}`);
    expect(byTag.body.items.map((p) => p.slug)).toEqual(['sleepy-bunny']);
    expect((await call<Page<Summary>>('/patterns?difficulty=advanced')).body.total).toBe(0);
  });

  it('paginates with stable totals', async () => {
    const first = await call<Page<Summary>>('/patterns?pageSize=1&page=1');
    const second = await call<Page<Summary>>('/patterns?pageSize=1&page=2');
    const third = await call<Page<Summary>>('/patterns?pageSize=1&page=3');
    expect(first.body).toMatchObject({ total: 2, hasMore: true, pageSize: 1, page: 1 });
    expect(second.body.hasMore).toBe(false);
    expect(third.body.items).toEqual([]);
    expect(first.body.items[0]?.id).not.toBe(second.body.items[0]?.id);
  });

  it('searches English and Arabic text, including diacritics and alef variants', async () => {
    expect(
      (await call<Page<Summary>>('/patterns/search?q=bunny')).body.items.map((p) => p.slug),
    ).toEqual(['sleepy-bunny']);
    expect((await call<Page<Summary>>('/patterns/search?q=magic ring')).body.items).toHaveLength(1);
    expect(
      (
        await call<Page<Summary>>(`/patterns/search?q=${encodeURIComponent('الأرنب')}`)
      ).body.items.map((p) => p.slug),
    ).toEqual(['arnab-nayem']);
    expect(
      (await call<Page<Summary>>(`/patterns/search?q=${encodeURIComponent('الارنب')}`)).body.items,
    ).toHaveLength(1);
    expect(
      (await call<Page<Summary>>(`/patterns/search?q=${encodeURIComponent('الأَرْنَبُ')}`)).body.items,
    ).toHaveLength(1);
  });

  it('treats SQL metacharacters as plain text', async () => {
    for (const q of ["' OR 1=1 --", "x'; DROP TABLE patterns; --", '%', '_', '\\']) {
      const res = await call<Page<Summary>>(`/patterns/search?q=${encodeURIComponent(q)}`);
      expect(res.status, q).toBe(200);
      expect(res.body.items, q).toEqual([]);
    }
    expect((await call<Page<Summary>>('/patterns')).body.total).toBe(2); // table intact
  });

  it('rejects invalid and unknown query parameters', async () => {
    expect((await call('/patterns?pageSize=500')).status).toBe(400);
    expect((await call('/patterns?page=0')).status).toBe(400);
    expect((await call('/patterns?sort=hacked')).status).toBe(400);
    expect((await call('/patterns?unknown=1')).status).toBe(400);
    expect((await call('/patterns/not-a-uuid')).status).toBe(400);
    expect((await call('/patterns/search')).status).toBe(400);
  });

  it('serves the home feed and the ad config from the database only', async () => {
    const home = await call<{ newest: Summary[]; categories: { slug: string }[] }>(
      '/home?locale=en',
    );
    expect(home.status).toBe(200);
    expect(home.body.newest.map((p) => p.slug)).toEqual(['sleepy-bunny']);
    const ads = await call<{ items: unknown[]; isSampleData: boolean }>('/config/ads');
    expect(ads.body).toEqual({ items: [], isSampleData: false }); // the seeded placement is disabled
    const config = await call<{ features: { ads: boolean } }>('/config');
    expect(config.body.features.ads).toBe(false);
  });
});
