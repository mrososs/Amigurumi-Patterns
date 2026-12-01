/* eslint-disable vue/one-component-per-file -- small host components drive the composables under test */
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Category, MediaRef } from '@amigurumi/contracts';
import type { Transport } from '@amigurumi/api-client';
import CategoryBubble from './CategoryBubble.vue';
import CategoryTile from './CategoryTile.vue';
import { errorBody, mountWithApp, reply, settle } from './testing.ts';
import { useCategoryIndex } from './useCategoryIndex.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('./testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

function media(id: string, url: string): MediaRef {
  return {
    id,
    width: 960,
    height: 1200,
    variants: [
      { width: 960, url: `${url}-960.webp` },
      { width: 480, url: `${url}-480.webp` },
    ],
    placeholder: null,
    altText: { en: 'A cover', ar: 'غلاف' },
  };
}

const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${n.toString(16).padStart(2, '0')}`;

function category(
  n: number,
  extra: Partial<Category> & { cover?: MediaRef | null } = {},
): Category {
  return {
    id: ID(n),
    slug: `cat-${n}`,
    name: { ar: `قسم ${n}`, en: `Category ${n}` },
    description: null,
    coverMediaId: null,
    sortOrder: n,
    patternCount: 3,
    ...extra,
  };
}

/** Category 1 has its own cover, 2 has none in the response (older server), 3 only has a pattern cover in the feed, 4 has nothing. */
function backend(): Transport {
  const own = media(ID(0x71), 'https://cdn.test/own');
  const fromPattern = media(ID(0x72), 'https://cdn.test/pattern');
  const list = [
    category(1, { cover: own }),
    category(2),
    category(3, { cover: null }),
    category(4, { cover: null }),
  ];
  // Category 2 is also covered by a pattern; the key `cover` is absent on that category (older API).
  const feed = {
    featured: [],
    newest: [
      { id: ID(0x91), categoryId: ID(2), cover: fromPattern },
      { id: ID(0x92), categoryId: ID(3), cover: fromPattern },
    ],
    popular: [],
    categories: list,
  };
  return (request) => {
    if (request.operationId === 'listCategories') return reply(200, { items: list });
    if (request.operationId === 'getHomeFeed') return reply(200, feed);
    return reply(503, errorBody('unavailable'));
  };
}

const Host = defineComponent({
  setup() {
    const index = useCategoryIndex();
    return () =>
      h(
        'ul',
        index.categories.value.map((c) =>
          h('li', { 'data-testid': `cover-${c.slug}` }, index.coverOf(c.id)?.id ?? 'none'),
        ),
      );
  },
});

describe('category covers', () => {
  it('prefers Category.cover, falls back to a pattern cover, and never crashes when there is none', async () => {
    const { wrapper } = await mountWithApp(Host, { transport: backend(), routes });
    await settle();
    expect(wrapper.get('[data-testid="cover-cat-1"]').text()).toBe(ID(0x71));
    // `cover` absent from the response: fall back
    expect(wrapper.get('[data-testid="cover-cat-2"]').text()).toBe(ID(0x72));
    // `cover: null`: fall back to the feed as well
    expect(wrapper.get('[data-testid="cover-cat-3"]').text()).toBe(ID(0x72));
    // nothing anywhere: the tile will show its placeholder
    expect(wrapper.get('[data-testid="cover-cat-4"]').text()).toBe('none');
  });

  it('survives a feed that fails: only Category.cover is used, the rest is the placeholder', async () => {
    const base = backend();
    const noFeed: Transport = (request) =>
      request.operationId === 'getHomeFeed'
        ? reply(500, errorBody('internal_error'))
        : base(request);
    const { wrapper } = await mountWithApp(Host, { transport: noFeed, routes });
    await settle();
    expect(wrapper.get('[data-testid="cover-cat-1"]').text()).toBe(ID(0x71));
    expect(wrapper.get('[data-testid="cover-cat-2"]').text()).toBe('none');
  });
});

describe('category tile and bubble', () => {
  it('render the photograph (smallest variant, all variants as srcset) when a cover is present', async () => {
    const { wrapper } = await mountWithApp(CategoryTile, {
      transport: backend(),
      routes,
      props: { category: category(1), cover: media(ID(0x71), 'https://cdn.test/own') },
    });
    const img = wrapper.get('img');
    expect(img.attributes('src')).toBe('https://cdn.test/own-480.webp');
    expect(img.attributes('srcset')).toContain('https://cdn.test/own-960.webp 960w');
    expect(wrapper.text()).toContain('Category 1');
  });

  it('render the labelled placeholder (no <img>, name and count still shown) when there is no cover', async () => {
    const tile = await mountWithApp(CategoryTile, {
      transport: backend(),
      routes,
      props: { category: category(4), cover: null },
    });
    expect(tile.wrapper.find('img').exists()).toBe(false);
    expect(tile.wrapper.find('.ag-photo__missing').exists()).toBe(true);
    expect(tile.wrapper.text()).toContain('Category 4');

    const bubble = await mountWithApp(CategoryBubble, {
      transport: backend(),
      routes,
      props: { category: category(4), cover: null },
    });
    expect(bubble.wrapper.find('img').exists()).toBe(false);
    expect(bubble.wrapper.text()).toContain('Category 4');
  });
});

describe('empty categories', () => {
  const Browse = defineComponent({
    setup() {
      const index = useCategoryIndex();
      return () =>
        h('div', [
          h(
            'ul',
            { 'data-testid': 'offered' },
            index.visibleCategories.value.map((c) => h('li', c.slug)),
          ),
          h('p', { 'data-testid': 'name-of-empty' }, index.nameOf(ID(5))),
        ]);
    },
  });

  it('are never offered for browsing, but their name can still be looked up', async () => {
    const transport: Transport = (request) =>
      request.operationId === 'listCategories'
        ? reply(200, { items: [category(1), category(5, { patternCount: 0 })] })
        : backend()(request);
    const { wrapper } = await mountWithApp(Browse, { transport, routes });
    await settle();
    expect(wrapper.get('[data-testid="offered"]').text()).toBe('cat-1');
    expect(wrapper.get('[data-testid="name-of-empty"]').text()).not.toBe('');
  });
});
