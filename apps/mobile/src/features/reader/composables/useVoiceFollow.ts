import { computed, watch, type Ref } from 'vue';
import { listTextBlocks, type ArticleDocument } from '@amigurumi/article-schema';
import { findBlockElement } from '../lib/position.ts';
import type { ReaderScroll } from './useReaderScroll.ts';
import type { VoiceReader } from './useVoiceReader.ts';

/**
 * Shows which paragraph the (prototype) voice reader is on: marks it in the article and keeps it on screen while it plays.
 * Returns the text of that paragraph, shortened, for the mini player and the expanded sheet.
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

  watch(voice.activeBlockId, (id, previous) => {
    const box = articleBox.value;
    if (!box) return;
    if (previous) findBlockElement(box, previous)?.classList.remove('ag-speaking');
    if (!id) return;
    const el = findBlockElement(box, id);
    el?.classList.add('ag-speaking');
    const area = scroller.value?.getBoundingClientRect();
    const rect = el?.getBoundingClientRect();
    if (area && rect && (rect.top < area.top + 8 || rect.bottom > area.bottom - 96)) {
      scroll.jumpToBlock(id, true);
    }
  });

  return { voiceLabel };
}
