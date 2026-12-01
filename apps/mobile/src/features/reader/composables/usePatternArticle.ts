import { computed, ref, watch, type Ref } from 'vue';
import { parseForRender } from '@amigurumi/article-renderer';
import { isApiClientError } from '@amigurumi/api-client';
import { usePatternQuery } from '../api.ts';

export type ArticleViewState =
  | 'loading'
  | 'error'
  /** 404: removed, unpublished or archived since the reader last saw it. */
  | 'not-found'
  /** The article failed validation and is never partially rendered. */
  | 'unavailable'
  | 'ready';

/**
 * Loads a pattern and validates its article before anything is rendered. An article that fails validation is never
 * partially rendered: the state becomes `unavailable` and the page shows the "article unavailable" panel.
 * The pattern is re-fetched every time the reader opens it, so edits made in the dashboard (a new article revision)
 * reach the reader and saved annotations are re-resolved against the new text.
 */
export function usePatternArticle(patternId: Ref<string>) {
  const query = usePatternQuery(patternId);

  /** When the request behind `query.data` started (used to ignore stale `favorited` flags). */
  const requestedAt = ref(Date.now());
  watch(
    () => query.fetchStatus.value,
    (status) => {
      if (status === 'fetching') requestedAt.value = Date.now();
    },
    { immediate: true },
  );

  const parsed = computed(() =>
    query.data.value ? parseForRender(query.data.value.article) : null,
  );
  const pattern = computed(() => query.data.value ?? null);
  const article = computed(() => {
    const result = parsed.value;
    return result?.ok ? result.article : null;
  });

  const state = computed<ArticleViewState>(() => {
    if (query.isError.value && !query.data.value) {
      return isApiClientError(query.error.value) && query.error.value.code === 'not_found'
        ? 'not-found'
        : 'error';
    }
    if (
      query.isError.value &&
      isApiClientError(query.error.value) &&
      query.error.value.code === 'not_found'
    ) {
      return 'not-found'; // it existed a moment ago and is gone now
    }
    if (!query.data.value) return 'loading';
    return parsed.value?.ok ? 'ready' : 'unavailable';
  });

  return { query, pattern, article, state, requestedAt };
}
