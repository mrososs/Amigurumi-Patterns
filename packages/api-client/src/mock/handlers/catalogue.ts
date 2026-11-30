import type { StoredPattern } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate } from './util.ts';
import {
  allCategories,
  allTags,
  isPublished,
  normalizeSearch,
  searchText,
  toDetail,
  toSummary,
} from './views.ts';

const byPublished = (a: StoredPattern, b: StoredPattern): number =>
  (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');

export const catalogueHandlers: HandlerGroup<
  | 'getConfig'
  | 'getAdConfig'
  | 'getHomeFeed'
  | 'listPatterns'
  | 'searchPatterns'
  | 'getPattern'
  | 'listCategories'
  | 'listTags'
> = {
  getConfig: () =>
    ok({
      minSupportedAppVersion: '0.1.0',
      apiVersion: 1,
      features: { ads: true, voiceReader: true },
    }),

  getAdConfig: ({ db }) =>
    ok({
      items: [...db.adPlacements.values()].filter((p) => p.enabled),
      // The mock never serves real ads, whatever the placement says.
      isSampleData: true,
    }),

  getHomeFeed: ({ db, input }) => {
    const { locale } = input.query;
    const published = [...db.patterns.values()]
      .filter((p) => isPublished(p) && (!locale || p.locale === locale))
      .sort(byPublished);
    const featured = published.filter((p) => p.coverMediaId !== null).slice(0, 3);
    const popular = [...published].sort((a, b) => b.views - a.views).slice(0, 8);
    return ok({
      featured: featured.map((p) => toSummary(db, p)),
      newest: published.slice(0, 8).map((p) => toSummary(db, p)),
      popular: popular.map((p) => toSummary(db, p)),
      categories: allCategories(db),
    });
  },

  listPatterns: ({ db, input }) => {
    const q = input.query;
    const items = [...db.patterns.values()].filter(
      (p) =>
        isPublished(p) &&
        (!q.locale || p.locale === q.locale) &&
        (!q.categoryId || p.categoryId === q.categoryId) &&
        (!q.tagId || p.tagIds.includes(q.tagId)) &&
        (!q.difficulty || p.difficulty === q.difficulty),
    );
    if (q.sort === 'popular') items.sort((a, b) => b.views - a.views);
    else if (q.sort === 'title')
      items.sort((a, b) => a.title.localeCompare(b.title, collatorLocale(q.locale)));
    else items.sort(byPublished);
    const page = paginate(items, q.page, q.pageSize);
    return ok({ ...page, items: page.items.map((p) => toSummary(db, p)) });
  },

  searchPatterns: ({ db, input }) => {
    const q = input.query;
    const terms = normalizeSearch(q.q).split(/\s+/u).filter(Boolean);
    const items = [...db.patterns.values()]
      .filter((p) => isPublished(p) && (!q.locale || p.locale === q.locale))
      .filter((p) => {
        const haystack = searchText(p);
        return terms.every((t) => haystack.includes(t));
      })
      .sort((a, b) => {
        // Title matches first, then newest.
        const rank = (p: StoredPattern): number =>
          terms.every((t) => normalizeSearch(p.title).includes(t)) ? 0 : 1;
        return rank(a) - rank(b) || byPublished(a, b);
      });
    const page = paginate(items, q.page, q.pageSize);
    return ok({ ...page, items: page.items.map((p) => toSummary(db, p)) });
  },

  getPattern: ({ db, input }) => {
    const pattern = db.patterns.get(input.params.id);
    // Drafts, scheduled and archived patterns are invisible to public routes.
    if (!pattern || !isPublished(pattern)) return notFound('Pattern');
    const detail = toDetail(db, pattern);
    return detail ? ok(detail) : fail('internal_error', 'Pattern has no category');
  },

  listCategories: ({ db }) => ok({ items: allCategories(db) }),

  listTags: ({ db }) => ok({ items: allTags(db) }),
};

/** `localeCompare` locale for the requested catalogue language. */
function collatorLocale(locale: 'ar' | 'en' | undefined): string {
  return locale ?? 'en';
}
