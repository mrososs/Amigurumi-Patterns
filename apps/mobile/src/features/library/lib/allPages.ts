export interface PageResult<T> {
  items: T[];
  hasMore: boolean;
}

/** Hard stop for a looping or runaway server. 50 pages x 100 = 5000 items. */
export const MAX_PAGES = 50;
export const PAGE_SIZE = 100;

/**
 * Reads EVERY page of an offset-paginated list (`hasMore` until it is false), never just the first page.
 * Items are returned in order and de-duplicated by `keyOf` when given (a page boundary can move while paging).
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PageResult<T>>,
  keyOf?: (item: T) => string,
  maxPages: number = MAX_PAGES,
): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await fetchPage(page);
    for (const item of result.items) {
      if (keyOf) {
        const key = keyOf(item);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      out.push(item);
    }
    if (!result.hasMore) break;
  }
  return out;
}
