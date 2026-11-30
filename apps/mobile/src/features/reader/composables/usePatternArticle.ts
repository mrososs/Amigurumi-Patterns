import { computed, type Ref } from 'vue';
import { parseForRender } from '@amigurumi/article-renderer';
import { isApiClientError } from '@amigurumi/api-client';
import { usePatternQuery } from '../api.ts';

export type ArticleViewState = 'loading' | 'error' | 'not-found' | 'unavailable' | 'ready';

/**
 * Loads a pattern and validates its article before anything is rendered. An article that fails validation is never
 * partially rendered: the state becomes `unavailable` and the page shows the "article unavailable" panel.
 */
export function usePatternArticle(patternId: Ref<string>) {
  const query = usePatternQuery(patternId);

  const parsed = computed(() =>
    query.data.value ? parseForRender(query.data.value.article) : null,
  );
  const pattern = computed(() => query.data.value ?? null);
  const article = computed(() => {
    const result = parsed.value;
    return result?.ok ? result.article : null;
  });

  const state = computed<ArticleViewState>(() => {
    if (query.isError.value) {
      return isApiClientError(query.error.value) && query.error.value.code === 'not_found'
        ? 'not-found'
        : 'error';
    }
    if (!query.data.value) return 'loading';
    return parsed.value?.ok ? 'ready' : 'unavailable';
  });

  return { query, pattern, article, state };
}
