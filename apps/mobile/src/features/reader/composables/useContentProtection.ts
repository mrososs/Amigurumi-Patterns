import { computed, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';
import type { ArticleDocument } from '@amigurumi/article-schema';
import { useProtectionGate, type ProtectionGate } from '../../../native/useProtection.ts';
import type { ArticleViewState } from './usePatternArticle.ts';

/**
 * Shows something once per reader visit: it appears the first time `condition` is true during a visit and stays until
 * the visit ends (`endVisit`). Re-rendering the article, opening a sheet or selecting text never shows it again.
 */
export function useOncePerVisit(condition: MaybeRefOrGetter<boolean>) {
  const visible = ref(false);
  let done = false;

  function show(): void {
    if (done || !toValue(condition)) return;
    done = true;
    visible.value = true;
  }

  watch(() => toValue(condition), show, { immediate: true });

  return {
    visible: visible as Readonly<Ref<boolean>>,
    /** The reader page is entered (again): the notice may appear once more. */
    startVisit: show,
    /** The reader page is left. */
    endVisit(): void {
      done = false;
      visible.value = false;
    },
  };
}

export type GatedViewState = ArticleViewState | 'protection-pending' | 'protection-failed';

/**
 * Fail closed: the article (and everything derived from it) exists only while protection is allowed. While the native
 * flag is being confirmed the view state is `protection-pending` (skeleton); when it could not be set it is
 * `protection-failed` (error with Retry). Load errors, 404 and invalid articles pass through unchanged, they show no
 * instructions.
 */
export function useGatedArticle(
  loaded: Readonly<Ref<ArticleDocument | null>>,
  loadState: Readonly<Ref<ArticleViewState>>,
  gate: Pick<ProtectionGate, 'allowed' | 'blocked'>,
) {
  const article = computed(() => (gate.allowed.value ? loaded.value : null));
  const state = computed<GatedViewState>(() => {
    if (loadState.value !== 'ready' || gate.allowed.value) return loadState.value;
    return gate.blocked.value ? 'protection-failed' : 'protection-pending';
  });
  return { article, state };
}

/**
 * The reader's protection state. ALL patterns are protected (the backend `protected` flag is not consulted for the
 * decision). The scope itself is held by the router (`route`) and by `usePageProtectionScope` (while the page is on
 * screen); this only reads the result.
 *
 * `gate` decides what to render: nothing protected until `gate.allowed` (skeleton while confirming, error with Retry on
 * `native-failed`). `notice` is the one-time message (native: screenshots are disabled; web: honest alternative).
 */
export function useContentProtection() {
  const gate: ProtectionGate = useProtectionGate();
  const notice = useOncePerVisit(gate.allowed);
  return { gate, notice };
}
