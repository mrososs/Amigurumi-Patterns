<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import {
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
} from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import { isApiClientError } from '@amigurumi/api-client';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatDate, formatRelative, formatTime } from '@amigurumi/localization';
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSessionStore } from '../../../stores/session.ts';
import IconButton from '../../reader/components/IconButton.vue';
import { useNotebookNoteQuery } from '../api.ts';
import ChecklistView from '../components/ChecklistView.vue';
import ConflictDialog from '../components/ConflictDialog.vue';
import DeleteNoteDialog from '../components/DeleteNoteDialog.vue';
import DueChip from '../components/DueChip.vue';
import SyncBadge from '../components/SyncBadge.vue';
import { NOTEBOOK_HOME, useNoteActions } from '../composables/useNoteActions.ts';
import { useNotebook } from '../composables/useNotebook.ts';
import { checklistProgress, todayIso } from '../lib/model.ts';

const { t, locale } = useLocale();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const notebook = useNotebook();

const signedIn = computed(() => session.isSignedIn);
/** Follows the route only while it points at a note, not after the router moved on to another screen. */
const noteId = ref(String(route.params.id ?? ''));
watch(
  () => route.path,
  (path) => {
    const match = /^\/notebook\/([^/]+)$/u.exec(path);
    if (match?.[1] && match[1] !== 'new') noteId.value = decodeURIComponent(match[1]);
  },
);
const query = useNotebookNoteQuery(noteId, signedIn);
watch(
  () => query.data.value,
  (note) => {
    if (note) notebook.ingest([note]);
  },
  { immediate: true },
);

const actions = useNoteActions(() => noteId.value);
const view = actions.view;
const note = computed(() => view.value?.note);
const today = computed(() => todayIso());
const progress = computed(() => (note.value ? checklistProgress(note.value) : null));
const isList = computed(() => note.value?.type === 'checklist' || note.value?.type === 'shopping');
const archived = computed(() => note.value?.archivedAt != null);
const notFound = computed(
  () =>
    view.value === undefined &&
    isApiClientError(query.error.value) &&
    query.error.value.code === 'not_found',
);
const failed = computed(() => view.value === undefined && query.isError.value && !notFound.value);
const loading = computed(() => view.value === undefined && !query.isError.value);

const reminderLine = computed(() => {
  const reminder = note.value?.reminder;
  if (!reminder) return '';
  return t('notebook.detail.reminderLine', {
    date: formatDate(`${reminder.date}T00:00`, locale.value, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }),
    time: formatTime(`${reminder.date}T${reminder.time}`, locale.value),
  });
});
const updated = computed(() =>
  note.value
    ? t('notebook.detail.updated', { when: formatRelative(note.value.updatedAt, locale.value) })
    : '',
);

function toggleItem(itemId: string): void {
  const current = note.value;
  if (!current) return;
  const items = current.items.map((item) =>
    item.id === itemId ? { ...item, done: !item.done } : item,
  );
  void actions.patch({ items });
}
</script>

<template>
  <ion-page>
    <TopBar :title="t('notebook.detail.title')" :fallback="NOTEBOOK_HOME">
      <template #end>
        <IconButton
          v-if="note"
          :label="t('notebook.detail.edit')"
          data-testid="detail-edit"
          @click="router.push(`/notebook/${noteId}/edit`)"
        >
          <Pencil :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </IconButton>
      </template>
    </TopBar>

    <ion-content class="nb-detail-content">
      <div class="nb-detail">
        <SignInPrompt v-if="!signedIn" />
        <div
          v-else-if="loading"
          class="nb-detail__loading"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton height="160px" radius="16px" />
          <AgSkeleton height="56px" radius="12px" />
        </div>
        <EmptyState
          v-else-if="notFound"
          :title="t('notebook.detail.notFoundTitle')"
          :body="t('notebook.detail.notFoundBody')"
        >
          <AgButton variant="secondary" @click="router.replace(NOTEBOOK_HOME)">
            {{ t('notebook.title') }}
          </AgButton>
        </EmptyState>
        <ErrorState v-else-if="failed" :error="query.error.value" @retry="query.refetch()" />

        <template v-else-if="note && view">
          <SyncBadge :status="view.status" @retry="notebook.retryAll()" />
          <p
            v-if="archived"
            class="nb-detail__archived"
            role="status"
            data-testid="archived-notice"
          >
            {{ t('notebook.detail.archived') }}
          </p>

          <article class="nb-sheet" :class="`is-${note.color}`" data-testid="note-detail">
            <div class="nb-sheet__top">
              <span class="nb-sheet__category">{{
                t(`notebook.categories.${note.category}`)
              }}</span>
              <span class="nb-sheet__type">{{ t(`notebook.types.${note.type}`) }}</span>
              <Pin
                v-if="note.pinned"
                :size="iconSizes.inline"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
            </div>
            <h1 class="nb-sheet__title" :class="{ 'is-done': note.completed }">
              {{ note.title.trim() || t('notebook.card.untitled') }}
            </h1>
            <p v-if="note.customerName" class="nb-sheet__customer">
              <span class="nb-sheet__label">{{ t('notebook.detail.customer') }}</span>
              {{ note.customerName }}
            </p>
            <div v-if="note.dueDate || reminderLine || note.completed" class="nb-sheet__meta">
              <DueChip
                v-if="note.dueDate"
                :due-date="note.dueDate"
                :completed="note.completed"
                :today="today"
                :locale="locale"
              />
              <span v-if="note.completed" class="nb-sheet__done" data-testid="detail-completed">
                <Check :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
                {{ t('notebook.card.completed') }}
              </span>
              <span v-if="reminderLine" class="nb-sheet__reminder" data-testid="detail-reminder">
                <Bell :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
                {{ t('notebook.detail.reminder') }}: {{ reminderLine }}
              </span>
            </div>

            <p v-if="note.body.trim()" class="nb-sheet__body" data-testid="detail-body">
              {{ note.body }}
            </p>

            <section v-if="isList" class="nb-sheet__list">
              <h2 class="nb-sheet__heading">
                {{ t('notebook.detail.checklist') }}
                <span v-if="progress" class="nb-sheet__count">
                  {{ t('notebook.card.progress', { done: progress.done, total: progress.total }) }}
                </span>
              </h2>
              <ChecklistView :items="note.items" @toggle="toggleItem" />
            </section>
            <p class="nb-sheet__updated">{{ updated }}</p>
          </article>

          <div
            class="nb-detail__actions"
            role="group"
            :aria-label="t('notebook.detail.actionsLabel')"
          >
            <AgButton
              variant="soft"
              block
              data-testid="detail-complete"
              @click="actions.patch({ completed: !note.completed })"
            >
              <component
                :is="note.completed ? RotateCcw : Check"
                :size="iconSizes.default"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              {{ note.completed ? t('notebook.detail.markOpen') : t('notebook.detail.markDone') }}
            </AgButton>
            <AgButton
              variant="secondary"
              block
              data-testid="detail-pin"
              @click="actions.patch({ pinned: !note.pinned })"
            >
              <component
                :is="note.pinned ? PinOff : Pin"
                :size="iconSizes.default"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              {{ note.pinned ? t('notebook.detail.unpin') : t('notebook.detail.pin') }}
            </AgButton>
            <AgButton
              v-if="!archived"
              variant="secondary"
              block
              :loading="actions.busy.value"
              data-testid="detail-archive"
              @click="actions.archive"
            >
              <Archive :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
              {{ t('notebook.detail.archive') }}
            </AgButton>
            <AgButton
              v-else
              variant="secondary"
              block
              :loading="actions.busy.value"
              data-testid="detail-restore"
              @click="actions.restore"
            >
              <ArchiveRestore
                :size="iconSizes.default"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              {{ t('notebook.detail.restore') }}
            </AgButton>
            <AgButton variant="danger" block data-testid="detail-delete" @click="actions.askDelete">
              <Trash2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
              {{ t('notebook.detail.delete') }}
            </AgButton>
          </div>
        </template>
      </div>
    </ion-content>

    <DeleteNoteDialog
      :open="actions.deleteOpen.value"
      :busy="actions.busy.value"
      @confirm="actions.confirmDelete"
      @cancel="actions.cancelDelete"
    />
    <ConflictDialog
      :open="actions.conflictOpen.value"
      :busy="actions.busy.value"
      @mine="actions.resolveConflict('mine')"
      @theirs="actions.resolveConflict('theirs')"
    />
  </ion-page>
</template>

<style scoped>
.nb-detail-content {
  --background: var(--ag-bg);
}
.nb-detail {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
  font-family: var(--ag-font-ui);
}
.nb-detail__loading,
.nb-detail__actions {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
}
.nb-detail__archived {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--ag-radius-md);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 13px;
  font-weight: 700;
}
.nb-sheet {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
  padding: var(--ag-space-4);
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  box-shadow: var(--ag-e1);
  color: var(--ag-ink);
}
.nb-sheet.is-yellow {
  background: var(--ag-hl-yellow);
}
.nb-sheet.is-pink {
  background: var(--ag-hl-pink);
}
.nb-sheet.is-green {
  background: var(--ag-hl-green);
}
.nb-sheet.is-blue {
  background: var(--ag-hl-blue);
}
.nb-sheet.is-lilac {
  background: var(--ag-hl-lilac);
}
.nb-sheet:not(.is-default) {
  border-color: transparent;
}
.nb-sheet__top {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  color: var(--ag-ink2);
  font-size: 12px;
  font-weight: 800;
}
.nb-sheet__type::before {
  content: '·';
  margin-inline-end: var(--ag-space-2);
}
.nb-sheet__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.nb-sheet__title.is-done {
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}
.nb-sheet__customer {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.nb-sheet__label {
  margin-inline-end: var(--ag-space-2);
  color: var(--ag-ink2);
  font-size: 12.5px;
  font-weight: 800;
}
.nb-sheet__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.nb-sheet__done,
.nb-sheet__reminder {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ag-ink2);
  font-size: 13px;
  font-weight: 700;
}
.nb-sheet__done {
  color: var(--ag-success);
}
.nb-sheet__body {
  margin: 0;
  font-size: 15.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.nb-sheet__heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 0 0 var(--ag-space-1);
  color: var(--ag-ink2);
  font-size: 13px;
  font-weight: 800;
}
.nb-sheet__count {
  font-size: 12px;
}
.nb-sheet__updated {
  margin: 0;
  color: var(--ag-ink2);
  font-size: 12px;
}
</style>
