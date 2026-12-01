import type { CallOutput } from '@amigurumi/api-client';
import type { PatternStatus } from '@amigurumi/contracts';

/** One row of the patterns table (no article body, with view counts). */
export type PatternRow = CallOutput<'adminListPatterns'>['items'][number];

export type PatternSortKey = 'updated' | 'title' | 'views';

export type StatusTab = 'all' | PatternStatus;

export const STATUS_TABS: readonly StatusTab[] = [
  'all',
  'published',
  'draft',
  'scheduled',
  'archived',
];

export interface PatternFilters {
  search: string;
  status: StatusTab;
  locale: '' | 'ar' | 'en';
  categoryId: string;
  sort: PatternSortKey;
  page: number;
}

/** API sorts have a fixed direction: newest first, most viewed first, title A to Z. */
export function sortDirection(key: PatternSortKey): { id: string; desc: boolean } {
  return { id: key, desc: key !== 'title' };
}
