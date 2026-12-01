<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IonContent, IonHeader, IonPage, IonToolbar } from '@ionic/vue';
import { NotebookPen, Plus } from '@lucide/vue';
import { useRouter } from 'vue-router';
import type { NotebookCategory, NotebookNote, NotebookNoteType } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import PullRefresher from '../../../shared/components/PullRefresher.vue';
import SearchField from '../../../shared/components/SearchField.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { useNotebookList, useNotebookSummary } from '../api.ts';
import CategoryChips from '../components/CategoryChips.vue';
import ListControls from '../components/ListControls.vue';
import NoteCard from '../components/NoteCard.vue';
import NotebookPrototypeNote from '../components/NotebookPrototypeNote.vue';
import TypeChooserSheet from '../components/TypeChooserSheet.vue';
import { useDebouncedValue } from '../composables/useDebouncedValue.ts';
import { useNotebook } from '../composables/useNotebook.ts';
import {
  isFiltered,
  matchesParams,
  todayIso,
  type CompletedFilter,
  type ListParams,
  type NotebookSort,
  type NotebookView,
} from '../lib/model.ts';
import type { NoteView } from '../lib/noteSync.ts';
import '../../reader/reader.css';

const { t, locale } = useLocale();
const router = useRouter();
const session = useSessionStore();
const notebook = useNotebook();

const signedIn = computed(() => session.isSignedIn);
const today = computed(() => todayIso());

// Filters. The search text goes to the server 300 ms after the last key.
const searchText = ref('');
const search = useDebouncedValue(searchText, 300);
const category = ref<NotebookCategory | null>(null);
const view = ref<NotebookView>('active');
const completed = ref<CompletedFilter>('all');
const sort = ref<NotebookSort>('updated');
const params = computed<ListParams>(() => ({
  q: search.value.value,
  category: category.value,
  view: view.value,
  completed: completed.value,
  sort: sort.value,
}));
const filtered = computed(() => isFiltered(params.value));

const list = useNotebookList(params, signedIn);
const summary = useNotebookSummary(signedIn);

const serverNotes = computed<NotebookNote[]>(
  () => list.data.value?.pages.flatMap((page) => page.items) ?? [],
);
watch(serverNotes, (notes) => notebook.ingest(notes), { immediate: true });

/** Server notes with their unconfirmed edits applied, plus notes created here that the server has not confirmed yet. */
const rows = computed<NoteView[]>(() => {
  const fromServer = serverNotes.value
    .filter((note) => !notebook.isDeleted(note.id))
    .map((note) => notebook.view(note.id) ?? { note, status: 'synced' as const, isNew: false });
  const known = new Set(fromServer.map((row) => row.note.id));
  const unconfirmed = notebook.unconfirmed.filter(
    (row) => !known.has(row.note.id) && matchesParams(row.note, params.value),
  );
  return [...unconfirmed, ...fromServer];
});
const pinned = computed(() => rows.value.filter((row) => row.note.pinned));
const others = computed(() => rows.value.filter((row) => !row.note.pinned));
/** Pinned and Recent sections only make sense for the plain active list. */
const sectioned = computed(() => view.value === 'active' && !filtered.value);
const hasSearch = computed(() => params.value.q.trim() !== '');

const sections = computed(() => {
  if (sectioned.value) {
    return [
      { key: 'pinned', rows: pinned.value },
      { key: 'recent', rows: others.value },
    ].filter((section) => section.rows.length > 0);
  }
  const key = hasSearch.value ? 'results' : view.value === 'archived' ? 'archived' : 'results';
  return rows.value.length > 0 ? [{ key, rows: rows.value }] : [];
});

const chooserOpen = ref(false);

function open(id: string): void {
  router.push(`/notebook/${id}`);
}
function choose(type: NotebookNoteType): void {
  chooserOpen.value = false;
  router.push(`/notebook/new?type=${type}`);
}
function clearFilters(): void {
  searchText.value = '';
  search.flush();
  category.value = null;
  completed.value = 'all';
}
async function refresh(): Promise<void> {
  await Promise.all([list.refetch(), summary.refetch()]);
}
function retry(): void {
  void notebook.retryAll();
}
</script>

<template>
  <ion-page>
    <ion-header class="ag-flat-header">
      <ion-toolbar class="nb-toolbar">
        <div class="nb-bar">
          <h1 class="nb-title">{{ t('notebook.title') }}</h1>
        </div>
      </ion-toolbar>
    </ion-header>

    <ion-content class="nb-content">
      <PullRefresher :refresh="refresh" />
      <div class="nb">
        <SignInPrompt v-if="!signedIn" />
        <template v-else>
          <p class="nb__intro">{{ t('notebook.intro') }}</p>
          <NotebookPrototypeNote />
          <OfflineBanner />

          <SearchField
            v-model="searchText"
            class="nb__search"
            :label="t('notebook.search.label')"
            :placeholder="t('notebook.search.placeholder')"
            @submit="search.flush()"
            @clear="search.flush()"
          />
          <CategoryChips
            :selected="category"
            :summary="summary.data.value"
            :locale="locale"
            @select="category = $event"
          />
          <ListControls v-model:view="view" v-model:completed="completed" v-model:sort="sort" />

          <div
            v-if="notebook.waiting > 0"
            class="nb__waiting"
            role="status"
            data-testid="waiting-banner"
          >
            <span>{{ t('notebook.sync.waiting', notebook.waiting) }}</span>
            <button type="button" class="nb__waiting-retry" @click="retry">
              {{ t('notebook.sync.retry') }}
            </button>
          </div>

          <div
            v-if="list.isPending.value"
            class="nb__list"
            role="status"
            :aria-label="t('state.loading')"
            data-testid="notebook-loading"
          >
            <AgSkeleton v-for="n in 3" :key="n" height="116px" radius="16px" />
          </div>

          <ErrorState v-else-if="list.isError.value" :error="list.error.value" @retry="refresh" />

          <EmptyState
            v-else-if="rows.length === 0 && view === 'archived'"
            :title="t('notebook.empty.archivedTitle')"
            :body="t('notebook.empty.archivedBody')"
            :icon="NotebookPen"
          />
          <EmptyState
            v-else-if="rows.length === 0 && filtered"
            :title="t('notebook.empty.noMatchTitle')"
            :body="t('notebook.empty.noMatchBody')"
            :icon="NotebookPen"
          >
            <AgButton variant="secondary" data-testid="clear-filters" @click="clearFilters">
              {{ t('notebook.empty.clearFilters') }}
            </AgButton>
          </EmptyState>
          <EmptyState
            v-else-if="rows.length === 0"
            :title="t('notebook.empty.title')"
            :body="t('notebook.empty.body')"
            :icon="NotebookPen"
          >
            <AgButton data-testid="empty-add" @click="chooserOpen = true">
              {{ t('notebook.empty.action') }}
            </AgButton>
          </EmptyState>

          <template v-else>
            <section
              v-for="section in sections"
              :key="section.key"
              class="nb__section"
              :data-testid="`section-${section.key}`"
            >
              <h2 class="nb__heading">{{ t(`notebook.sections.${section.key}`) }}</h2>
              <ul class="nb__list">
                <li v-for="row in section.rows" :key="row.note.id">
                  <NoteCard
                    :note="row.note"
                    :status="row.status"
                    :today="today"
                    :locale="locale"
                    @open="open(row.note.id)"
                    @retry="retry"
                    @resolve="open(row.note.id)"
                  />
                </li>
              </ul>
            </section>
            <AgButton
              v-if="list.hasNextPage.value"
              variant="secondary"
              block
              :loading="list.isFetchingNextPage.value"
              data-testid="load-more"
              @click="list.fetchNextPage()"
            >
              {{
                list.isFetchingNextPage.value ? t('notebook.loadingMore') : t('notebook.loadMore')
              }}
            </AgButton>
          </template>
        </template>
      </div>

      <div v-if="signedIn" slot="fixed" class="nb-fab-wrap">
        <button
          type="button"
          class="nb-fab"
          :aria-label="t('notebook.add')"
          data-testid="notebook-add"
          @click="chooserOpen = true"
        >
          <Plus :size="iconSizes.large" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
      </div>
    </ion-content>

    <TypeChooserSheet :open="chooserOpen" @choose="choose" @close="chooserOpen = false" />
  </ion-page>
</template>

<style scoped>
.nb-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --min-height: 60px;
}
.nb-bar {
  display: flex;
  align-items: center;
  padding-inline: var(--ag-page-margin);
}
.nb-title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 24px;
  font-weight: 600;
  color: var(--ag-ink);
}
.nb-content {
  --background: var(--ag-bg);
}
.nb {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) calc(96px + var(--ag-safe-bottom));
  font-family: var(--ag-font-ui);
}
.nb__intro {
  margin: 0;
  color: var(--ag-mut);
  font-size: 13.5px;
  line-height: 1.5;
}
.nb__section {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
}
.nb__heading {
  margin: var(--ag-space-2) 0 0;
  color: var(--ag-ink2);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.02em;
}
.nb__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.nb__waiting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-2);
  padding-inline: 12px 4px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-warning) 16%, var(--ag-surf));
  color: var(--ag-ink);
  font-size: 12.5px;
  font-weight: 600;
}
.nb__waiting-retry {
  min-block-size: var(--ag-target);
  padding-inline: 12px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}
.nb-fab-wrap {
  position: absolute;
  inset-inline-end: var(--ag-space-4);
  inset-block-end: calc(var(--ag-space-4) + var(--ag-safe-bottom));
  z-index: 10;
}
.nb-fab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 56px;
  block-size: 56px;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: var(--ag-pri);
  color: var(--ag-onpri);
  box-shadow: var(--ag-e2);
  cursor: pointer;
}
.nb-fab:focus-visible {
  outline: 3px solid var(--ag-ink);
  outline-offset: 3px;
}
</style>
