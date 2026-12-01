import { onScopeDispose, shallowRef, watch } from 'vue';
import { useQueryClient } from '@tanstack/vue-query';
import { queryKey, useApiClient } from '@amigurumi/api-client';
import type { MediaRef } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';
import { useLocale } from './useLocale.ts';

/** At most this many category lookups run at the same time: a screen of eight tiles never fires a burst. */
export const COVER_CONCURRENCY = 2;
/** A pattern's cover rarely changes: keep the lookup for a day (it also serves the next screen that asks). */
export const COVER_STALE_MS = 24 * 60 * 60_000;
/** How many of a category's newest patterns are looked at to find one with a cover. */
export const COVER_PATTERNS_PER_LOOKUP = 3;

/**
 * Covers borrowed from a category's own patterns, for categories whose `cover` the API does not provide (or whose
 * picture failed to load). Cheap and bounded: one small `listPatterns` call per category in the current language,
 * then (only when that language has no pattern with a cover) one in the other language, at most
 * {@link COVER_CONCURRENCY} at a time, each cached by TanStack Query for {@link COVER_STALE_MS}. Nothing is written
 * anywhere; a failed lookup simply leaves the placeholder.
 *
 * `wanted` returns the category ids that still need a cover; it is re-read whenever its reactive inputs change.
 */
export function useDerivedCovers(wanted: () => readonly string[]) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { locale } = useLocale();

  const settled = shallowRef(new Map<string, MediaRef | null>());
  const started = new Set<string>();
  let running = 0;
  let disposed = false;

  const slot = (categoryId: string, current: LocaleCode) => `${current}:${categoryId}`;

  async function coverIn(categoryId: string, current: LocaleCode): Promise<MediaRef | null> {
    const input = {
      query: {
        categoryId,
        locale: current,
        page: 1,
        pageSize: COVER_PATTERNS_PER_LOOKUP,
      },
    };
    const page = await queryClient.query({
      queryKey: queryKey('listPatterns', input),
      queryFn: () => client.call('listPatterns', input),
      staleTime: COVER_STALE_MS,
      retry: false,
    });
    return page.items.find((pattern) => pattern.cover !== null)?.cover ?? null;
  }

  async function resolve(categoryId: string, current: LocaleCode): Promise<MediaRef | null> {
    const other: LocaleCode = current === 'ar' ? 'en' : 'ar';
    return (await coverIn(categoryId, current)) ?? (await coverIn(categoryId, other));
  }

  function pump(): void {
    const current = locale.value;
    for (const categoryId of wanted()) {
      if (running >= COVER_CONCURRENCY) return;
      const key = slot(categoryId, current);
      if (started.has(key)) continue;
      started.add(key);
      running += 1;
      void resolve(categoryId, current)
        .catch(() => null)
        .then((cover) => {
          running -= 1;
          if (disposed) return;
          const next = new Map(settled.value);
          next.set(key, cover);
          settled.value = next;
          pump();
        });
    }
  }

  watch([wanted, locale], pump, { immediate: true });
  onScopeDispose(() => {
    disposed = true;
  });

  /** The derived cover, or `null` while it is being looked up, or when the category has no pattern with one. */
  function derivedCover(categoryId: string): MediaRef | null {
    return settled.value.get(slot(categoryId, locale.value)) ?? null;
  }

  return { derivedCover };
}
