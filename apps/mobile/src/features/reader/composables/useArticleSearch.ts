import { computed, onBeforeUnmount, ref, type Ref } from 'vue';
import type { ArticleDocument } from '@amigurumi/article-schema';
import { findBlockElement } from '../lib/position.ts';
import { hitsFor, searchArticle, type SearchResult } from '../lib/search.ts';
import { showSearchMatches } from '../lib/searchHighlight.ts';
import { pulseElement } from './useReaderTarget.ts';
import type { ReaderScroll } from './useReaderScroll.ts';

/**
 * Search inside the article text (paragraphs and headings, via `listTextBlocks`), from the contents sheet.
 * - Case, accents, Arabic diacritics, tatweel and alef/yeh variants are ignored (see `lib/search.ts`).
 * - Choosing a result jumps to its paragraph and marks every match in the article for a few seconds, then lets go.
 */
export function useArticleSearch(
  article: Ref<ArticleDocument | null>,
  root: Ref<HTMLElement | null>,
  scroll: ReaderScroll,
  options: { highlightMs?: number } = {},
) {
  const query = ref('');
  const highlightMs = options.highlightMs ?? 8000;
  let stopMarks: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const result = computed<SearchResult>(() =>
    article.value
      ? searchArticle(article.value, query.value)
      : { query: '', matches: [], total: 0, blocks: 0 },
  );
  const hits = computed(() => (article.value ? hitsFor(article.value, result.value.matches) : []));

  /** True while the temporary marks are on screen (the Android Back button clears them before it navigates). */
  const marksActive = ref(false);

  /** Remove the temporary marks. */
  function clearMarks(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    stopMarks?.();
    stopMarks = null;
    marksActive.value = false;
  }

  /** Jump to result `index` and mark all matches for a moment. Returns false when it cannot be found any more. */
  function choose(index: number): boolean {
    const match = result.value.matches[index];
    const box = root.value;
    if (!match || !box) return false;
    clearMarks();
    stopMarks = showSearchMatches(box, result.value.matches);
    marksActive.value = true;
    timer = setTimeout(clearMarks, highlightMs);
    const found = scroll.jumpToBlock(match.blockId, true);
    const el = findBlockElement(box, match.blockId);
    if (el) pulseElement(el);
    return found;
  }

  function setQuery(value: string): void {
    query.value = value;
    if (value.trim() === '') clearMarks();
  }

  onBeforeUnmount(clearMarks);

  return { query, result, hits, marksActive, setQuery, choose, clearMarks };
}
