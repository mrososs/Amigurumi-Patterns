import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { keepPreviousData } from '@tanstack/vue-query';
import {
  isApiClientError,
  useApiMutation,
  useApiQuery,
  useInvalidate,
  type CallOutput,
} from '@amigurumi/api-client';
import { useDebounced } from '../../../shared/composables/useDebounced.ts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { MAX_FEATURED, addFeatured, moveFeatured, removeFeatured, sameOrder } from '../featured.ts';

export type PublishedPattern = CallOutput<'adminListPatterns'>['items'][number];

/**
 * Editor for the patterns featured on the app's Home screen. The list is edited locally and only replaced on the
 * server by an explicit save. The API accepts published patterns only; a `400` means one of them was unpublished in
 * the meantime, which refreshes the data and explains instead of pretending the save worked.
 */
export function useFeaturedPatterns() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const settings = useApiQuery('adminGetSettings');
  const save = useApiMutation('adminSetFeaturedPatterns');

  const ids = ref<string[]>([]);
  const stale = ref(false);
  /** True once the user has edited the list, so a background refetch cannot overwrite their work. */
  const touched = ref(false);
  const formError = ref<string | null>(null);

  const stored = computed(() => settings.data.value?.featuredPatternIds ?? []);
  const dirty = computed(() => !sameOrder(ids.value, stored.value));
  const canEdit = computed(() => session.canEdit);

  // Follow the server whenever the user has no unsaved changes.
  watch(
    stored,
    (next) => {
      if (!touched.value) ids.value = [...next];
    },
    { immediate: true },
  );

  // Published patterns by title: titles for the rows, and the default picker list.
  const published = useApiQuery('adminListPatterns', {
    query: { status: 'published', pageSize: 100, sort: 'title' },
  });
  const known = computed(
    () => new Map((published.data.value?.items ?? []).map((p) => [p.id, p] as const)),
  );

  const searchTerm = ref('');
  const debounced = useDebounced(searchTerm, 300);
  const results = useApiQuery(
    'adminListPatterns',
    computed(() => ({
      query: {
        status: 'published' as const,
        pageSize: 20,
        sort: 'title' as const,
        ...(debounced.value.trim() ? { search: debounced.value.trim() } : {}),
      },
    })),
    { placeholderData: keepPreviousData },
  );
  const candidates = computed<PublishedPattern[]>(() => results.data.value?.items ?? []);

  const full = computed(() => ids.value.length >= MAX_FEATURED);

  function add(id: string) {
    if (!canEdit.value) return;
    touched.value = true;
    ids.value = addFeatured(ids.value, id);
  }
  function remove(id: string) {
    if (!canEdit.value) return;
    touched.value = true;
    ids.value = removeFeatured(ids.value, id);
  }
  function move(index: number, direction: -1 | 1) {
    if (!canEdit.value) return;
    touched.value = true;
    ids.value = moveFeatured(ids.value, index, direction);
  }
  function reset() {
    touched.value = false;
    ids.value = [...stored.value];
    stale.value = false;
    formError.value = null;
  }

  async function submit(): Promise<boolean> {
    if (!canEdit.value) return false;
    formError.value = null;
    stale.value = false;
    try {
      const saved = await save.mutateAsync({ body: { patternIds: ids.value } });
      touched.value = false;
      ids.value = [...saved.featuredPatternIds];
      toast.success(t('adminMisc.settings.featured.saved'));
      await invalidate('adminGetSettings');
      return true;
    } catch (failure) {
      if (isApiClientError(failure) && failure.status === 400) {
        // A pattern is no longer published: refresh what is published and what each row says about itself.
        stale.value = true;
        await invalidate('adminListPatterns', 'adminGetPattern');
      } else {
        formError.value = errorText(failure);
      }
      return false;
    }
  }

  return {
    settings,
    ids,
    known,
    candidates,
    searching: results.isFetching,
    searchTerm,
    full,
    dirty,
    canEdit,
    stale,
    formError,
    saving: save.isPending,
    max: MAX_FEATURED,
    add,
    remove,
    move,
    reset,
    submit,
    publishedQuery: published,
  };
}
