import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { PatternStatus } from '@amigurumi/contracts';

export type StatusCounts = Record<'all' | PatternStatus, number | null>;

/** Pattern totals per status: one `pageSize=1` query per status reads its `total`. */
export function usePatternCounts() {
  const query = (status?: PatternStatus) =>
    useApiQuery('adminListPatterns', { query: { pageSize: 1, ...(status ? { status } : {}) } });
  const all = query();
  const published = query('published');
  const draft = query('draft');
  const scheduled = query('scheduled');
  const archived = query('archived');

  return computed<StatusCounts>(() => ({
    all: all.data.value?.total ?? null,
    published: published.data.value?.total ?? null,
    draft: draft.data.value?.total ?? null,
    scheduled: scheduled.data.value?.total ?? null,
    archived: archived.data.value?.total ?? null,
  }));
}
