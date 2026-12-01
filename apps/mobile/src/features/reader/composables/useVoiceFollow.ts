import { computed, onBeforeUnmount, watch, type Ref } from 'vue';
import { listTextBlocks, type ArticleDocument } from '@amigurumi/article-schema';
import { findBlockElement } from '../lib/position.ts';
import { createVoiceHighlighter, type VoiceHighlighter } from '../lib/voiceHighlight.ts';
import type { ReaderScroll } from './useReaderScroll.ts';
import type { VoiceReader } from './useVoiceReader.ts';

/**
 * Shows what the voice reader is saying: marks the paragraph (and the word, when the engine reports it) in the article
 * without changing the article DOM, and keeps the paragraph on screen while it plays (smooth scrolling respects the
 * system's reduced-motion setting, see `scrollToTop`). Returns the text of the paragraph, shortened, for the mini player
 * and the expanded sheet.
 */
export function useVoiceFollow(
  voice: VoiceReader,
  article: Ref<ArticleDocument | null>,
  articleBox: Ref<HTMLElement | null>,
  scroller: Ref<HTMLElement | null>,
  scroll: ReaderScroll,
) {
  const blockText = computed(
    () => new Map(article.value ? listTextBlocks(article.value).map((b) => [b.id, b.text]) : []),
  );
  const voiceLabel = computed(() =>
    (blockText.value.get(voice.state.value.unitId ?? '') ?? '').slice(0, 110),
  );

  let highlighter: VoiceHighlighter | null = null;
  let highlighterRoot: HTMLElement | null = null;

  function marks(box: HTMLElement): VoiceHighlighter {
    if (!highlighter || highlighterRoot !== box) {
      highlighter?.clear();
      highlighter = createVoiceHighlighter(box);
      highlighterRoot = box;
    }
    return highlighter;
  }

  /** The word range, only while it belongs to the paragraph that is being marked. */
  const spokenWord = computed(() => {
    const range = voice.state.value.range;
    const id = voice.activeBlockId.value;
    return range && id && range.unitId === id ? { start: range.start, end: range.end } : null;
  });

  function scrollIntoView(box: HTMLElement, id: string): void {
    const el = findBlockElement(box, id);
    const area = scroller.value?.getBoundingClientRect();
    const rect = el?.getBoundingClientRect();
    if (area && rect && (rect.top < area.top + 8 || rect.bottom > area.bottom - 96)) {
      scroll.jumpToBlock(id, true);
    }
  }

  watch(voice.activeBlockId, (id) => {
    const box = articleBox.value;
    if (!box) return;
    if (!id) {
      marks(box).clear();
      return;
    }
    marks(box).show(id, spokenWord.value);
    scrollIntoView(box, id);
  });

  watch(spokenWord, (word) => {
    const box = articleBox.value;
    const id = voice.activeBlockId.value;
    if (box && id) marks(box).show(id, word);
  });

  // The article can be rendered again (a note was added, the pattern was refreshed): mark the new DOM.
  watch(article, () => {
    const box = articleBox.value;
    const id = voice.activeBlockId.value;
    if (box && id) marks(box).show(id, spokenWord.value);
  });

  onBeforeUnmount(() => {
    highlighter?.clear();
    highlighter = null;
  });

  return { voiceLabel, spokenWord };
}
