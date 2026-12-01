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
 * Voice reader state for the reader page. The engine is the `TextToSpeech` service: Android `TextToSpeech` in the app, the
 * browser voice (a preview) or a silent simulation on the web; `state.engine` says which, and the UI shows it.
 * The units are the article's text blocks in reading order (language = the PATTERN's language), and the paragraph being
 * read is exposed as `activeBlockId` so the page can highlight it.
 */
export function useVoiceReader(
  article: Ref<ArticleDocument | null>,
  locale: Ref<'ar' | 'en'>,
  options: { engine?: TextToSpeech; onBoundary?: (boundary: TtsBoundary) => void } = {},
) {
  const engine = options.engine ?? useNative().createTts();
  const state = shallowRef<TtsState>(engine.getState());
  /** The mini player is shown while a session exists (listening, paused or needing attention). */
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
      expanded.value = false;
      engine.load(doc ? units(doc) : [], lang);
    },
    { immediate: true },
  );

  // A voice that cannot start needs the reader's attention: open the sheet that explains it and offers the way out.
  watch(
    () => state.value.status,
    (status) => {
      if (sessionOpen.value && (status === 'missing-voice' || status === 'error')) {
        expanded.value = true;
      }
    },
  );

  const isPlaying = computed(() => state.value.status === 'playing');
  const hasText = computed(() => state.value.count > 0);
  const needsAttention = computed(
    () => state.value.status === 'missing-voice' || state.value.status === 'error',
  );
  const activeBlockId = computed(() => {
    const status = state.value.status;
    const showing = status === 'playing' || status === 'paused' || status === 'loading';
    return sessionOpen.value && showing ? state.value.unitId : null;
  });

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
    const status = state.value.status;
    if (status === 'playing' || status === 'loading') engine.pause();
    else if (status === 'idle') engine.speak(Math.max(state.value.index, 0));
    else engine.resume(); // paused, finished (restarts), error / missing-voice (try again)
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
    needsAttention,
    activeBlockId,
    start,
    toggle,
    close,
    previous: () => {
      engine.previous();
    },
    next: () => {
      engine.next();
    },
    repeat: () => {
      engine.repeat();
    },
    retry: () => {
      engine.retry();
    },
    installVoice: () => engine.installVoice(),
  };
}

export type VoiceReader = ReturnType<typeof useVoiceReader>;
