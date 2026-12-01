<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { Archive, ArchiveRestore, Trash2 } from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import { isApiClientError } from '@amigurumi/api-client';
import { NotebookNoteTypeSchema, type NotebookNoteType } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import SignInPrompt from '../../../shared/components/SignInPrompt.vue';
import TopBar from '../../../shared/components/TopBar.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { useNotebookNoteQuery } from '../api.ts';
import ConflictDialog from '../components/ConflictDialog.vue';
import DeleteNoteDialog from '../components/DeleteNoteDialog.vue';
import DraftOfferDialog from '../components/DraftOfferDialog.vue';
import NoteForm from '../components/NoteForm.vue';
import NotebookDialog from '../components/NotebookDialog.vue';
import SyncBadge from '../components/SyncBadge.vue';
import { useLeaveGuard } from '../composables/useLeaveGuard.ts';
import { NOTEBOOK_HOME, useNoteActions } from '../composables/useNoteActions.ts';
import { diffFields, useNoteEditor } from '../composables/useNoteEditor.ts';
import { useNotebook } from '../composables/useNotebook.ts';
import { emptyFields, fieldsOf } from '../lib/model.ts';
import type { WriteResult } from '../lib/noteSync.ts';
import { errorsFromServer, validateNote, type NoteErrors } from '../lib/validation.ts';
import '../notebook.css';

const { t, locale } = useLocale();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const session = useSessionStore();
const notebook = useNotebook();

const signedIn = computed(() => session.isSignedIn);
/**
 * `/notebook/new?type=checklist` creates, `/notebook/:id/edit` edits. Read ONCE: the router keeps this page alive while
 * it animates away, and by then `route` already points at the next screen.
 */
const noteIdValue = typeof route.params.id === 'string' ? route.params.id : '';
const noteId = computed(() => noteIdValue);
const isEdit = noteIdValue !== '';
const mode = isEdit ? 'edit' : 'create';
const typeParsed = NotebookNoteTypeSchema.safeParse(route.query.type);
const newType: NotebookNoteType = typeParsed.success ? typeParsed.data : 'note';

// The note being edited: what this device already holds, refreshed from the server.
const query = useNotebookNoteQuery(noteId, () => signedIn.value && isEdit);
watch(
  () => query.data.value,
  (note) => {
    if (note) notebook.ingest([note]);
  },
  { immediate: true },
);
const current = computed(() => (isEdit ? notebook.view(noteId.value) : undefined));

const editor = useNoteEditor(
  () => (isEdit ? `edit:${noteId.value}` : `new:${newType}`),
  () => (isEdit ? (current.value ? fieldsOf(current.value.note) : null) : emptyFields(newType)),
  notebook,
);

const errors = ref<NoteErrors>({});
const saving = ref(false);
const guard = useLeaveGuard(() => editor.dirty.value);
const actions = useNoteActions(() => noteId.value, {
  onTheirs: (note) => editor.rebase(fieldsOf(note)),
});

const title = computed(() =>
  isEdit ? t('notebook.editor.editTitle') : t('notebook.editor.newTitle'),
);
const loading = computed(
  () => isEdit && !editor.ready.value && !query.isError.value && current.value === undefined,
);
const notFound = computed(
  () =>
    isEdit &&
    current.value === undefined &&
    isApiClientError(query.error.value) &&
    query.error.value.code === 'not_found',
);
const archived = computed(() => current.value?.note.archivedAt != null);

/** Leaves the editor: back to the note when it was opened from there, otherwise to it directly. */
function leaveTo(path: string): void {
  if (router.options.history.state.back === path) router.back();
  else void router.replace(path);
}

function finish(result: WriteResult, id: string): void {
  if (result.ok) {
    editor.markSaved();
    toast(t('notebook.editor.saved'));
    leaveTo(`/notebook/${id}`);
  } else if (result.kind === 'queued') {
    // The change is kept and retried; the note shows "not saved yet" until the server confirms.
    editor.markSaved();
    toast(t('notebook.editor.savedOffline'), 'error');
    leaveTo(`/notebook/${id}`);
  } else if (result.kind === 'conflict') {
    // The conflict dialog opens by itself (the note is in conflict).
  } else if (result.kind === 'gone') {
    toast(t('notebook.errors.notFound'), 'error');
    void router.replace(NOTEBOOK_HOME);
  } else {
    errors.value = isApiClientError(result.error) ? errorsFromServer(result.error.details) : {};
    toast(t('notebook.errors.saveFailed'), 'error');
  }
}

async function save(): Promise<void> {
  if (saving.value || !editor.ready.value) return;
  const found = validateNote(editor.cleaned.value);
  errors.value = found;
  if (Object.keys(found).length > 0) {
    toast(t('notebook.errors.generic'), 'error');
    return;
  }
  saving.value = true;
  try {
    if (isEdit) {
      const base = editor.baseline.value;
      const changes = base ? diffFields(base, editor.cleaned.value) : {};
      if (Object.keys(changes).length === 0) {
        editor.markSaved();
        leaveTo(`/notebook/${noteId.value}`);
        return;
      }
      finish(await notebook.patchNote(noteId.value, changes), noteId.value);
    } else {
      const created = notebook.createNote(editor.cleaned.value);
      finish(await created.result, created.id);
    }
  } finally {
    saving.value = false;
  }
}

/** "Keep my changes" in the conflict dialog: once the server has them, the editor is done. */
async function keepMine(): Promise<void> {
  await actions.resolveConflict('mine');
  if (actions.view.value?.status === 'synced') {
    editor.markSaved();
    toast(t('notebook.editor.saved'));
    leaveTo(`/notebook/${noteId.value}`);
  }
}

function cancel(): void {
  leaveTo(isEdit ? `/notebook/${noteId.value}` : NOTEBOOK_HOME);
}
</script>

<template>
  <ion-page>
    <TopBar :title="title" :fallback="isEdit ? `/notebook/${noteId}` : NOTEBOOK_HOME">
      <template #end>
        <AgButton
          v-if="signedIn && editor.ready.value"
          size="sm"
          :loading="saving"
          data-testid="editor-save"
          @click="save"
        >
          {{ t('notebook.editor.save') }}
        </AgButton>
      </template>
    </TopBar>

    <ion-content class="nb-editor-content">
      <div class="nb-editor">
        <SignInPrompt v-if="!signedIn" />
        <div
          v-else-if="loading"
          class="nb-editor__loading"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton v-for="n in 4" :key="n" height="56px" radius="12px" />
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
        <ErrorState
          v-else-if="query.isError.value && !editor.ready.value"
          :error="query.error.value"
          @retry="query.refetch()"
        />
        <template v-else-if="editor.ready.value">
          <SyncBadge v-if="current" :status="current.status" @retry="notebook.retryAll()" />
          <NoteForm v-model="editor.fields.value" :errors="errors" :mode="mode" />

          <div v-if="isEdit" class="nb-editor__danger">
            <AgButton
              v-if="!archived"
              variant="secondary"
              block
              :loading="actions.busy.value"
              data-testid="editor-archive"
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
              data-testid="editor-restore"
              @click="actions.restore"
            >
              <ArchiveRestore
                :size="iconSizes.default"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              {{ t('notebook.detail.restore') }}
            </AgButton>
            <AgButton variant="danger" block data-testid="editor-delete" @click="actions.askDelete">
              <Trash2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
              {{ t('notebook.detail.delete') }}
            </AgButton>
          </div>

          <div class="nb-editor__actions">
            <AgButton variant="secondary" data-testid="editor-cancel" @click="cancel">
              {{ t('notebook.editor.cancel') }}
            </AgButton>
            <AgButton :loading="saving" data-testid="editor-save-bottom" @click="save">
              {{ t('notebook.editor.save') }}
            </AgButton>
          </div>
        </template>
      </div>
    </ion-content>

    <NotebookDialog
      :open="guard.open.value"
      :title="t('notebook.editor.leave.title')"
      :body="t('notebook.editor.leave.body')"
      @close="guard.stay"
    >
      <template #actions>
        <AgButton data-testid="leave-stay" @click="guard.stay">
          {{ t('notebook.editor.leave.stay') }}
        </AgButton>
        <AgButton variant="secondary" data-testid="leave-confirm" @click="guard.leave">
          {{ t('notebook.editor.leave.leave') }}
        </AgButton>
      </template>
    </NotebookDialog>
    <DraftOfferDialog
      :open="editor.draftOffer.value !== null"
      :saved-at="editor.draftOffer.value?.savedAt ?? 0"
      :locale="locale"
      @restore="editor.restoreDraft"
      @discard="editor.discardOfferedDraft"
    />
    <ConflictDialog
      :open="actions.conflictOpen.value"
      :busy="actions.busy.value"
      @mine="keepMine"
      @theirs="actions.resolveConflict('theirs')"
    />
    <DeleteNoteDialog
      :open="actions.deleteOpen.value"
      :busy="actions.busy.value"
      @confirm="actions.confirmDelete"
      @cancel="actions.cancelDelete"
    />
  </ion-page>
</template>

<style scoped>
.nb-editor-content {
  --background: var(--ag-bg);
}
.nb-editor {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
  font-family: var(--ag-font-ui);
}
.nb-editor__loading,
.nb-editor__danger {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
}
.nb-editor__actions {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: var(--ag-space-3);
}
</style>
