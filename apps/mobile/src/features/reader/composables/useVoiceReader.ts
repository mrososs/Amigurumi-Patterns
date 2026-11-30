import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
import { listTextBlocks, type ArticleDocument } from '@amigurumi/article-schema';
import {
  useNative,
  type SpeechUnit,
  type TextToSpeech,
  type TtsBoundary,
  type TtsState,
} from '../../../native/index.ts';

/**
 * Voice reader state for the reader page. The engine is the `TextToSpeech` service (a SIMULATION in the web
 * prototype), the units are the article's text blocks in reading order, and the paragraph being read is exposed as
 * `activeBlockId` so the page can highlight it.
 */
export function useVoiceReader(
  article: Ref<ArticleDocument | null>,
  locale: Ref<'ar' | 'en'>,
  options: { engine?: TextToSpeech; onBoundary?: (boundary: TtsBoundary) => void } = {},
) {
  const engine = options.engine ?? useNative().createTts();
  const state = shallowRef<TtsState>(engine.getState());
  /** The mini player is shown while a session exists (playing or paused). */
  const sessionOpen = ref(false);
  const expanded = ref(false);

  const stopState = engine.subscribe((next) => {
    state.value = next;
  });
  const stopBoundary = engine.onBoundary((boundary) => {
    options.onBoundary?.(boundary);
  });

  function units(doc: ArticleDocument): SpeechUnit[] {
    return listTextBlocks(doc).map((b) => ({ id: b.id, text: b.text }));
  }

  watch(
    [article, locale],
    ([doc, lang]) => {
      sessionOpen.value = false;
      engine.stop();
      engine.load(doc ? units(doc) : [], lang);
    },
    { immediate: true },
  );

  const isPlaying = computed(() => state.value.status === 'playing');
  const hasText = computed(() => state.value.count > 0);
  const activeBlockId = computed(() =>
    sessionOpen.value && state.value.status !== 'idle' ? state.value.unitId : null,
  );

  /** Start listening, from a given block when known (the paragraph at the top of the screen). */
  function start(fromBlockId?: string | null): void {
    if (!hasText.value) return;
    const doc = article.value;
    const blocks = doc ? units(doc) : [];
    const index = fromBlockId
      ? Math.max(
          0,
          blocks.findIndex((b) => b.id === fromBlockId),
        )
      : 0;
    sessionOpen.value = true;
    engine.speak(index);
  }

  function toggle(): void {
    if (state.value.status === 'playing') engine.pause();
    else if (state.value.status === 'paused' || state.value.status === 'finished') engine.resume();
    else start();
  }

  function close(): void {
    engine.stop();
    sessionOpen.value = false;
    expanded.value = false;
  }

  onBeforeUnmount(() => {
    stopState();
    stopBoundary();
    engine.dispose();
  });

  return {
    engine,
    state,
    sessionOpen,
    expanded,
    isPlaying,
    hasText,
    activeBlockId,
    start,
    toggle,
    close,
  };
}

export type VoiceReader = ReturnType<typeof useVoiceReader>;
