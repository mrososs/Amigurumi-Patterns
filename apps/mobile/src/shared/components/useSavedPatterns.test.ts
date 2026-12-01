/* eslint-disable vue/one-component-per-file -- small host components drive the composables under test */
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import PatternCard from './PatternCard.vue';
import { errorBody, mountWithApp, presentedToasts, reply, settle } from './testing.ts';
import { useSavedPatterns } from './useSavedPatterns.ts';
import type { PatternSummary } from '@amigurumi/contracts';

vi.mock('@ionic/vue', async (original) =>
  (await import('./testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];
const SAVED = '0190a000-0000-7000-8000-0000000000b1';
const OTHER = '0190a000-0000-7000-8000-0000000000b2';

const pattern = (id: string): PatternSummary => ({
  id,
  slug: 'p',
  locale: 'en',
  title: 'Ellie the Elephant',
  summary: '',
  coverMediaId: null,
  categoryId: '0190a000-0000-7000-8000-0000000000c1',
  tagIds: [],
  difficulty: 'easy',
  readingMinutes: 7,
  designer: { name: 'A', url: null },
  credits: [],
  protected: false,
  status: 'published',
  publishedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  cover: null,
});

/** Cards wired exactly like the pages wire them. */
const Cards = defineComponent({
  setup() {
    const { isSaved, toggle } = useSavedPatterns();
    return () =>
      h(
        'div',
        [SAVED, OTHER].map((id) =>
          h(PatternCard, {
            pattern: pattern(id),
            saved: isSaved(id),
            onToggleSave: (v: string) => void toggle(v),
          }),
        ),
      );
  },
});

function favoritesBackend(
  addAnswer: () => ReturnType<typeof reply> = () =>
    reply(200, { patternId: OTHER, createdAt: '2026-01-01T00:00:00.000Z' }),
): Transport {
  return (request) => {
    switch (request.operationId) {
      case 'listFavorites':
        return reply(200, {
          items: [
            {
              favorite: { patternId: SAVED, createdAt: '2026-01-01T00:00:00.000Z' },
              pattern: pattern(SAVED),
            },
          ],
          page: 1,
          pageSize: 100,
          total: 1,
          hasMore: false,
        });
      case 'addFavorite':
        return addAnswer();
      default:
        return reply(503, errorBody('unavailable'));
    }
  };
}

const bookmarks = (wrapper: Awaited<ReturnType<typeof mountWithApp>>['wrapper']) =>
  wrapper.findAll('.mb-card__save');

describe('bookmarks on pattern cards use the shared favourites store', () => {
  it('shows saved patterns as saved after the whole list is loaded', async () => {
    const { wrapper, harness } = await mountWithApp(Cards, {
      transport: favoritesBackend(),
      routes,
      signedIn: true,
    });
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'listFavorites')).toHaveLength(1);
    expect(bookmarks(wrapper)[0]?.attributes('aria-pressed')).toBe('true');
    expect(bookmarks(wrapper)[1]?.attributes('aria-pressed')).toBe('false');
  });

  it('saves another pattern with addFavorite (optimistic)', async () => {
    const { wrapper, harness } = await mountWithApp(Cards, {
      transport: favoritesBackend(),
      routes,
      signedIn: true,
    });
    await settle();
    await bookmarks(wrapper)[1]?.trigger('click');
    await settle();
    const add = harness.calls.find((call) => call.operationId === 'addFavorite');
    expect(add?.params.patternId).toBe(OTHER);
    expect(bookmarks(wrapper)[1]?.attributes('aria-pressed')).toBe('true');
  });

  it('rolls the bookmark back and explains when saving fails', async () => {
    const { wrapper } = await mountWithApp(Cards, {
      transport: favoritesBackend(() => reply(429, errorBody('rate_limited'))),
      routes,
      signedIn: true,
    });
    await settle();
    await bookmarks(wrapper)[1]?.trigger('click');
    await settle();
    expect(bookmarks(wrapper)[1]?.attributes('aria-pressed')).toBe('false');
    expect(presentedToasts.at(-1)?.message).toContain('Too many attempts. Please wait a moment.');
  });

  it('sends a guest to sign in (and back) instead of saving, without asking for favourites', async () => {
    const { wrapper, harness } = await mountWithApp(Cards, {
      transport: favoritesBackend(),
      routes,
      initialRoute: '/search?q=ellie',
    });
    await settle();
    await bookmarks(wrapper)[0]?.trigger('click');
    await settle();
    expect(harness.calls).toHaveLength(0);
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
    expect(harness.router.currentRoute.value.query.redirect).toBe('/search?q=ellie');
  });
});
