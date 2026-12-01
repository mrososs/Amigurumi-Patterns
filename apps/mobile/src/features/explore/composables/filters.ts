import type { Difficulty, PatternSummary } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';

export type PatternSort = 'newest' | 'popular' | 'title';

export interface PatternFilters {
  difficulty: Difficulty | null;
  sort: PatternSort;
}

export const DEFAULT_FILTERS: Readonly<PatternFilters> = { difficulty: null, sort: 'newest' };
export const DIFFICULTIES: readonly Difficulty[] = ['beginner', 'easy', 'intermediate', 'advanced'];
export const SORTS: readonly PatternSort[] = ['newest', 'popular', 'title'];

export function isDefaultFilters(filters: PatternFilters): boolean {
  return filters.difficulty === null && filters.sort === DEFAULT_FILTERS.sort;
}

/**
 * The search endpoint has no filter or sort parameters, so the Search results screen narrows and orders the
 * patterns already loaded. "Most read" has no client-side meaning and keeps the server's relevance order.
 */
export function applyClientFilters(
  items: readonly PatternSummary[],
  filters: PatternFilters,
  locale: LocaleCode,
): PatternSummary[] {
  const filtered = filters.difficulty
    ? items.filter((item) => item.difficulty === filters.difficulty)
    : [...items];
  if (filters.sort === 'title') {
    return filtered.sort((a, b) => a.title.localeCompare(b.title, locale));
  }
  if (filters.sort === 'newest') {
    return filtered.sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.updatedAt).getTime() -
        new Date(a.publishedAt ?? a.updatedAt).getTime(),
    );
  }
  return filtered;
}
