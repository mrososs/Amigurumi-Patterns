export type GridEntry<T> = { kind: 'item'; key: string; item: T } | { kind: 'ad'; key: string };

/**
 * Inserts an advertisement slot after every `every`-th item (`/config/ads` `everyNth`). An ad is never placed
 * at the very end of the list, so a short list does not finish with an ad.
 */
export function interleaveAds<T>(
  items: readonly T[],
  every: number | null | undefined,
  keyOf: (item: T) => string,
): GridEntry<T>[] {
  const result: GridEntry<T>[] = [];
  const step = every && every >= 2 ? Math.floor(every) : 0;
  items.forEach((item, index) => {
    result.push({ kind: 'item', key: keyOf(item), item });
    const position = index + 1;
    if (step > 0 && position % step === 0 && position < items.length) {
      result.push({ kind: 'ad', key: `ad-${position}` });
    }
  });
  return result;
}
