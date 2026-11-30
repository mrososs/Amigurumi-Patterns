import { computed, reactive, ref, toRef, watch } from 'vue';
import { keepPreviousData } from '@tanstack/vue-query';
import { useI18n } from 'vue-i18n';
import { useApiMutation, useApiQuery, useInvalidate, type CallOutput } from '@amigurumi/api-client';
import { useDebounced } from '../../../shared/composables/useDebounced.ts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';

export type Reader = CallOutput<'adminListUsers'>['items'][number];

export const READER_PAGE_SIZE = 20;

export interface ReaderFilters {
  search: string;
  locale: '' | 'ar' | 'en';
  status: '' | 'active' | 'suspended' | 'deleted';
  page: number;
}

/** Readers: account facts only. The API has no route for notes, highlights, progress, favourites or reminders. */
export function useReaders() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const filters = reactive<ReaderFilters>({ search: '', locale: '', status: '', page: 1 });
  const search = useDebounced(toRef(filters, 'search'), 300);
  watch(
    () => [search.value, filters.locale, filters.status],
    () => {
      filters.page = 1;
    },
  );

  const list = useApiQuery(
    'adminListUsers',
    computed(() => ({
      query: {
        page: filters.page,
        pageSize: READER_PAGE_SIZE,
        ...(search.value.trim() ? { search: search.value.trim() } : {}),
        ...(filters.locale ? { locale: filters.locale } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
    })),
    { placeholderData: keepPreviousData },
  );

  const selectedId = ref<string | null>(null);
  const items = computed<Reader[]>(() => list.data.value?.items ?? []);
  const selected = computed(() => items.value.find((r) => r.id === selectedId.value) ?? null);
  const hasFilters = computed(
    () => search.value.trim() !== '' || filters.locale !== '' || filters.status !== '',
  );

  function clearFilters() {
    filters.search = '';
    filters.locale = '';
    filters.status = '';
    filters.page = 1;
  }

  // ── suspend / reactivate (owners) ───────────────────────────────────
  const statusMutation = useApiMutation('adminUpdateUserStatus');
  const pending = ref<{ reader: Reader; next: 'active' | 'suspended' } | null>(null);
  const statusError = ref<string | null>(null);

  function requestStatusChange(reader: Reader, next: 'active' | 'suspended') {
    if (!session.isOwner || reader.status === 'deleted') return;
    statusError.value = null;
    pending.value = { reader, next };
  }
  function cancelStatusChange() {
    if (statusMutation.isPending.value) return;
    pending.value = null;
    statusError.value = null;
  }
  async function confirmStatusChange(): Promise<boolean> {
    const current = pending.value;
    if (!current) return false;
    statusError.value = null;
    try {
      await statusMutation.mutateAsync({
        params: { id: current.reader.id },
        body: { status: current.next },
      });
      pending.value = null;
      toast.success(
        t(
          current.next === 'suspended'
            ? 'adminMisc.users.suspend.done'
            : 'adminMisc.users.reactivate.done',
        ),
      );
      await invalidate('adminListUsers');
      return true;
    } catch (failure) {
      statusError.value = errorText(failure);
      return false;
    }
  }

  return {
    filters,
    list,
    items,
    selectedId,
    selected,
    select: (id: string | null) => {
      selectedId.value = id;
    },
    hasFilters,
    clearFilters,
    pending,
    statusError,
    changingStatus: statusMutation.isPending,
    requestStatusChange,
    cancelStatusChange,
    confirmStatusChange,
  };
}
