/* eslint-disable vue/one-component-per-file -- small host components drive the composables under test */
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Category, MediaRef } from '@amigurumi/contracts';
import type { Transport } from '@amigurumi/api-client';
import CategoryBubble from './CategoryBubble.vue';
import CategoryTile from './CategoryTile.vue';
import { errorBody, mountWithApp, reply, settle } from './testing.ts';
import {
  COVER_CONCURRENCY,
  COVER_PATTERNS_PER_LOOKUP,
  COVER_STALE_MS,
} from './useDerivedCovers.ts';
import { useCategoryIndex, type CategoryIndexOptions } from './useCategoryIndex.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('./testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${n.toString(16).padStart(2, '0')}`;

function media(id: string): MediaRef {
  return {
    id,
    width: 960,
    height: 1200,
    variants: [{ width: 960, url: `https://cdn.test/${id}` }],
    placeholder: null,
    altText: { en: 'A cover', ar: 'غلاف' },
  };
}

function category(n: number, extra: Partial<Category> & { cover?: MediaRef | null } = {}) {
  return {
    id: ID(n),
    slug: `cat-${n}`,
    name: { ar: `قسم ${n}`, en: `Category ${n}` },
    description: null,
    coverMediaId: null,
    sortOrder: n,
    patternCount: 3,
    cover: null,
    ...extra,
  } satisfies Category;
}

interface Scenario {
  categories: ReturnType<typeof category>[];
  /** Category id to feed cover. */
  feed?: Record<string, MediaRef>;
  /** `${locale}:${categoryId}` to the cover of that category's first pattern (absent: no pattern). */
  patterns?: Record<string, MediaRef>;
  delay?: number;
}

/** A fake API that records every `listPatterns` call and how many ran at the same time. */
function scenario(spec: Scenario) {
  const lookups: { categoryId: string; locale: string; pageSize: number }[] = [];
  let running = 0;
  let peak = 0;
  const transport: Transport = async (request) => {
    if (request.operationId === 'listCategories') return reply(200, { items: spec.categories });
    if (request.operationId === 'getHomeFeed') {
      const newest = Object.entries(spec.feed ?? {}).map(([categoryId, cover], i) => ({
        id: ID(0xa0 + i),
        categoryId,
        cover,
      }));
      return reply(200, { featured: [], newest, popular: [], categories: spec.categories });
    }
    if (request.operationId === 'listPatterns') {
      const query = request.query as { categoryId: string; locale: string; pageSize: number };
      lookups.push({
        categoryId: query.categoryId,
        locale: query.locale,
        pageSize: query.pageSize,
      });
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, spec.delay ?? 0));
      running -= 1;
      const cover = spec.patterns?.[`${query.locale}:${query.categoryId}`];
      const items = cover ? [{ id: ID(0xc0), categoryId: query.categoryId, cover }] : [];
      return reply(200, {
        items,
        page: 1,
        pageSize: query.pageSize,
        total: items.length,
        hasMore: false,
      });
    }
    return reply(503, errorBody('unavailable'));
  };
  return { transport, lookups, peak: () => peak };
}

function host(options: CategoryIndexOptions) {
  return defineComponent({
    setup() {
      const index = useCategoryIndex(options);
      return () =>
        h(
          'ul',
          index.categories.value.map((c) =>
            h(
              'li',
              {
                'data-testid': `cover-${c.slug}`,
                onClick: () => {
                  index.reportBroken(String(index.coverOf(c.id)?.id));
                },
              },
              index.coverOf(c.id)?.id ?? 'none',
            ),
          ),
        );
    },
  });
}

const cover = (wrapper: { get: (selector: string) => { text: () => string } }, n: number) =>
  wrapper.get(`[data-testid="cover-cat-${n}"]`).text();

describe('category cover derivation', () => {
  const own = media(ID(0x71));
  const fromFeed = media(ID(0x72));
  const fromPatternEn = media(ID(0x73));
  const fromPatternAr = media(ID(0x74));

  const spec: Scenario = {
    categories: [
      category(1, { cover: own }),
      category(2),
      category(3),
      category(4),
      category(5),
      category(6, { patternCount: 0 }),
    ],
    feed: { [ID(2)]: fromFeed },
    patterns: {
      [`en:${ID(3)}`]: fromPatternEn,
      // the English list of category 4 is empty: its cover comes from the Arabic patterns
      [`ar:${ID(4)}`]: fromPatternAr,
    },
  };

  it('uses its own cover, then the feed cover, then its own patterns (any language), then nothing', async () => {
    const fake = scenario(spec);
    const { wrapper } = await mountWithApp(host({ deriveCovers: true }), {
      transport: fake.transport,
      routes,
    });
    await settle(20);
    expect(cover(wrapper, 1)).toBe(own.id);
    expect(cover(wrapper, 2)).toBe(fromFeed.id);
    expect(cover(wrapper, 3)).toBe(fromPatternEn.id);
    expect(cover(wrapper, 4)).toBe(fromPatternAr.id);
    expect(cover(wrapper, 5)).toBe('none');
    // no lookup for covered categories, none for the category without patterns
    const asked = new Set(fake.lookups.map((l) => l.categoryId));
    expect([...asked].sort()).toEqual([ID(3), ID(4), ID(5)].sort());
    // current language first; the other one only when the first had no cover
    expect(fake.lookups.filter((l) => l.categoryId === ID(3)).map((l) => l.locale)).toEqual(['en']);
    expect(fake.lookups.filter((l) => l.categoryId === ID(4)).map((l) => l.locale)).toEqual([
      'en',
      'ar',
    ]);
  });

  it('is off unless a screen asks for it (name-only screens cost nothing extra)', async () => {
    const fake = scenario(spec);
    const { wrapper } = await mountWithApp(host({}), { transport: fake.transport, routes });
    await settle(20);
    expect(fake.lookups).toHaveLength(0);
    expect(cover(wrapper, 3)).toBe('none');
  });

  it('can be limited to the categories a screen shows', async () => {
    const fake = scenario(spec);
    await mountWithApp(host({ deriveCovers: () => [ID(3)] }), {
      transport: fake.transport,
      routes,
    });
    await settle(20);
    expect([...new Set(fake.lookups.map((l) => l.categoryId))]).toEqual([ID(3)]);
  });

  it('is bounded: small pages, a few lookups at a time, long-lived cache', async () => {
    const many = Array.from({ length: 8 }, (_, i) => category(i + 1));
    const fake = scenario({ categories: many, delay: 15 });
    await mountWithApp(host({ deriveCovers: true }), { transport: fake.transport, routes });
    await settle(60);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(fake.peak()).toBeLessThanOrEqual(COVER_CONCURRENCY);
    expect(fake.lookups.every((l) => l.pageSize === COVER_PATTERNS_PER_LOOKUP)).toBe(true);
    expect(COVER_PATTERNS_PER_LOOKUP).toBeLessThanOrEqual(5);
    expect(COVER_STALE_MS).toBeGreaterThanOrEqual(60 * 60_000);
    // every category was looked up in both languages (no cover anywhere), nothing twice
    const keys = fake.lookups.map((l) => `${l.locale}:${l.categoryId}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(16);
  });

  it('shares one lookup between screens asking at the same time', async () => {
    const fake = scenario({ ...spec, delay: 10 });
    const Two = defineComponent({
      setup: () => () =>
        h('div', [h(host({ deriveCovers: true })), h(host({ deriveCovers: true }))]),
    });
    await mountWithApp(Two, { transport: fake.transport, routes });
    await settle(30);
    const keys = fake.lookups.map((l) => `${l.locale}:${l.categoryId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('survives failing pattern lookups: the placeholder stays', async () => {
    const base = scenario(spec);
    const failing: Transport = (request) =>
      request.operationId === 'listPatterns'
        ? reply(500, errorBody('internal_error'))
        : base.transport(request);
    const { wrapper } = await mountWithApp(host({ deriveCovers: true }), {
      transport: failing,
      routes,
    });
    await settle(30);
    expect(cover(wrapper, 1)).toBe(own.id);
    expect(cover(wrapper, 3)).toBe('none');
  });

  it('moves on to the next candidate when a picture failed to load', async () => {
    const fake = scenario({
      ...spec,
      patterns: { ...spec.patterns, [`en:${ID(1)}`]: fromPatternEn },
    });
    const { wrapper } = await mountWithApp(host({ deriveCovers: true }), {
      transport: fake.transport,
      routes,
    });
    await settle(20);
    expect(cover(wrapper, 1)).toBe(own.id);
    await wrapper.get('[data-testid="cover-cat-1"]').trigger('click');
    await settle(20);
    expect(cover(wrapper, 1)).toBe(fromPatternEn.id);
    // that one fails as well: the placeholder
    await wrapper.get('[data-testid="cover-cat-1"]').trigger('click');
    await settle(20);
    expect(cover(wrapper, 1)).toBe('none');
  });
});

describe('category tile and bubble: pictures that fail to load', () => {
  const props = { category: category(1), cover: media(ID(0x71)) };
  const nothing = scenario({ categories: [category(1)] });

  it.each([
    ['tile', CategoryTile],
    ['bubble', CategoryBubble],
  ])(
    '%s falls back to the placeholder on <img> error and tells its parent',
    async (_name, component) => {
      const { wrapper } = await mountWithApp(component, {
        transport: nothing.transport,
        routes,
        props,
      });
      expect(wrapper.find('img').exists()).toBe(true);
      await wrapper.get('img').trigger('error');
      expect(wrapper.find('img').exists()).toBe(false);
      expect(wrapper.find('.ag-photo__missing').exists()).toBe(true);
      expect(wrapper.emitted('coverFailed')).toEqual([[props.cover.id]]);
      // the category name is still there
      expect(wrapper.text()).toContain('Category 1');
    },
  );

  it.each([
    ['tile', CategoryTile],
    ['bubble', CategoryBubble],
  ])(
    '%s placeholder has no broken-image symbol and nothing alarming to read',
    async (_name, component) => {
      const { wrapper } = await mountWithApp(component, {
        transport: nothing.transport,
        routes,
        props: { category: category(1), cover: null },
      });
      const missing = wrapper.get('.ag-photo__missing');
      expect(missing.find('img').exists()).toBe(false);
      expect(missing.html()).not.toMatch(/image-off|lucide-image/i);
      expect(missing.find('svg').exists()).toBe(true);
      expect(missing.get('svg').attributes('aria-hidden')).toBe('true');
      // decorative (empty alt): hidden from assistive tech, the category name carries the meaning
      expect(missing.attributes('aria-hidden')).toBe('true');
      expect(missing.attributes('role')).toBeUndefined();
    },
  );
});
