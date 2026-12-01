export const MAX_FEATURED = 10;

/** Adds an id at the end unless it is already there or the list is full. */
export function addFeatured(ids: readonly string[], id: string, max = MAX_FEATURED): string[] {
  if (ids.includes(id) || ids.length >= max) return [...ids];
  return [...ids, id];
}

export function removeFeatured(ids: readonly string[], id: string): string[] {
  return ids.filter((x) => x !== id);
}

/** Moves the item at `index` one place up (-1) or down (1). Out-of-range moves leave the order unchanged. */
export function moveFeatured(ids: readonly string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  const next = [...ids];
  const a = next[index];
  const b = next[target];
  if (a === undefined || b === undefined) return next;
  next[index] = b;
  next[target] = a;
  return next;
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
