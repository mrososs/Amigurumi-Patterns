<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  IonAlert,
  IonContent,
  IonHeader,
  IonPage,
  IonToast,
  IonToolbar,
  useIonRouter,
} from '@ionic/vue';
import { ArrowLeft, Search } from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgBadge, AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import { useSessionStore } from '../../../stores/session.ts';
import { useAnnotations } from '../composables/useAnnotations.ts';
import { useLocaleFormat } from '../composables/useLocaleFormat.ts';
import { usePatternArticle } from '../composables/usePatternArticle.ts';
import { useToast } from '../composables/useToast.ts';
import { matchesAnnotation, type AnnotationEntry } from '../lib/annotations.ts';
import { readerLocation } from '../lib/deepLink.ts';
import { friendlyDate } from '../lib/dates.ts';
import IconButton from '../components/IconButton.vue';
import NoteCard from '../components/NoteCard.vue';
import NoteEditorSheet from '../components/NoteEditorSheet.vue';
import '../reader.css';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const ionRouter = useIonRouter();
const session = useSessionStore();
const fmt = useLocaleFormat();
const toast = useToast();

const patternId = ref(String(route.params.id ?? ''));
const signedIn = computed(() => session.isSignedIn);
const { pattern, article, state } = usePatternArticle(patternId);
const annotations = useAnnotations(patternId, article, signedIn);

const search = ref('');
const visible = computed(() =>
  annotations.resolved.value.entries.filter((e) => matchesAnnotation(e, search.value)),
);
const notes = computed(() => visible.value.filter((e) => e.kind === 'note'));
const highlights = computed(() => visible.value.filter((e) => e.kind === 'highlight'));
const total = computed(() => annotations.resolved.value.entries.length);
const locale = computed(() => pattern.value?.locale ?? fmt.locale.value);

const dayLabels = computed(() => ({ today: t('time.today'), yesterday: t('time.yesterday') }));
const when = (entry: AnnotationEntry) =>
  friendlyDate(entry.updatedAt ?? entry.createdAt, fmt.locale.value, dayLabels.value);

function goBack(): void {
  if (ionRouter.canGoBack()) ionRouter.back();
  else ionRouter.navigate(`/pattern/${patternId.value}`, 'back', 'replace');
}

/** Opens the reader at the original place: `/pattern/:id?block=..&start=..&end=..&annotation=..`. */
function jump(entry: AnnotationEntry): void {
  if (!entry.location) return;
  void router.push(readerLocation(patternId.value, { ...entry.location, annotationId: entry.id }));
}

// Editing and deleting.
const editing = ref<AnnotationEntry | null>(null);
const saving = ref(false);
const removing = ref<AnnotationEntry | null>(null);

async function saveEdit(value: { body: string; color: AnnotationEntry['color'] }): Promise<void> {
  const entry = editing.value;
  if (!entry) return;
  saving.value = true;
  const result = await annotations.saveNote({
    id: entry.id,
    anchor: entry.anchor,
    body: value.body,
    color: value.color,
  });
  saving.value = false;
  if (result.ok) editing.value = null;
  toast.show(
    t(result.ok ? 'reader.toast.noteSaved' : 'reader.toast.saveFailed'),
    result.ok ? 'info' : 'error',
  );
}

async function confirmDelete(entry: AnnotationEntry): Promise<void> {
  const result =
    entry.kind === 'note'
      ? await annotations.removeNote(entry.id)
      : await annotations.removeHighlight(entry.id);
  const okKey =
    entry.kind === 'note' ? 'reader.toast.noteDeleted' : 'reader.toast.highlightRemoved';
  toast.show(t(result.ok ? okKey : 'reader.toast.saveFailed'), result.ok ? 'info' : 'error');
}

const alertButtons = computed(() => [
  { text: t('reader.note.cancel'), role: 'cancel' },
  {
    text: t('reader.note.delete'),
    role: 'destructive',
    handler: () => {
      const entry = removing.value;
      if (entry) void confirmDelete(entry);
    },
  },
]);
</script>

<template>
  <ion-page>
    <ion-header class="ag-flat-header">
      <ion-toolbar class="ag-pn-toolbar">
        <div class="ag-pn-bar">
          <IconButton :label="t('reader.topbar.back')" @click="goBack">
            <ArrowLeft
              class="ag-mirror"
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
          </IconButton>
          <h1 class="ag-pn-title">{{ t('reader.notes.title') }}</h1>
          <AgBadge tone="primary">{{ fmt.number(total) }}</AgBadge>
        </div>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ag-pn-content">
      <div class="ag-pn">
        <StatePanel v-if="!signedIn" :title="t('reader.notes.signIn')">
          <AgButton @click="ionRouter.push('/auth/login')">{{ t('reader.end.signIn') }}</AgButton>
        </StatePanel>

        <div v-else-if="state === 'loading' || annotations.isLoading.value" class="ag-pn__loading">
          <AgSkeleton height="44px" radius="22px" />
          <AgSkeleton height="110px" radius="14px" />
          <AgSkeleton height="110px" radius="14px" />
        </div>

        <StatePanel
          v-else-if="state !== 'ready' || annotations.isError.value"
          :title="t('state.errorTitle')"
          :body="t('reader.notes.loadError')"
        />

        <template v-else>
          <label class="ag-pn__search">
            <Search :size="iconSizes.inline + 3" :stroke-width="ICON_STROKE" aria-hidden="true" />
            <input
              v-model="search"
              type="search"
              :placeholder="t('reader.notes.search')"
              :aria-label="t('reader.notes.search')"
            />
          </label>

          <StatePanel
            v-if="total === 0"
            :title="t('reader.notes.emptyTitle')"
            :body="t('reader.notes.emptyBody')"
          />
          <StatePanel v-else-if="visible.length === 0" :title="t('reader.notes.noMatch')" />

          <section v-if="notes.length > 0" class="ag-pn__group" aria-labelledby="ag-pn-notes">
            <h2 id="ag-pn-notes" class="ag-pn__heading">{{ t('reader.notes.notesSection') }}</h2>
            <NoteCard
              v-for="entry in notes"
              :key="entry.id"
              kind="note"
              :color="entry.color"
              :quote="entry.anchor.quote"
              :body="entry.body"
              :date-label="when(entry)"
              :status="entry.status"
              :quote-locale="locale"
              @jump="jump(entry)"
              @edit="editing = entry"
              @delete="removing = entry"
            />
          </section>

          <section v-if="highlights.length > 0" class="ag-pn__group" aria-labelledby="ag-pn-hl">
            <h2 id="ag-pn-hl" class="ag-pn__heading">{{ t('reader.notes.highlightsSection') }}</h2>
            <NoteCard
              v-for="entry in highlights"
              :key="entry.id"
              kind="highlight"
              :color="entry.color"
              :quote="entry.anchor.quote"
              :body="null"
              :date-label="when(entry)"
              :status="entry.status"
              :quote-locale="locale"
              @jump="jump(entry)"
              @delete="removing = entry"
            />
          </section>
        </template>
      </div>
    </ion-content>

    <NoteEditorSheet
      :open="editing !== null"
      mode="edit"
      :quote="editing?.anchor.quote ?? ''"
      :initial-body="editing?.body ?? ''"
      :initial-color="editing?.color ?? 'yellow'"
      :locale="fmt.locale.value"
      :saving="saving"
      @save="saveEdit"
      @delete="
        () => {
          const entry = editing;
          editing = null;
          if (entry) removing = entry;
        }
      "
      @close="editing = null"
    />
    <ion-alert
      :is-open="removing !== null"
      :header="
        removing?.kind === 'note'
          ? t('reader.note.deleteTitle')
          : t('reader.notes.deleteHighlightTitle')
      "
      :message="
        removing?.kind === 'note'
          ? t('reader.note.deleteBody')
          : t('reader.notes.deleteHighlightBody')
      "
      :buttons="alertButtons"
      @did-dismiss="removing = null"
    />
    <ion-toast
      :is-open="toast.open.value"
      :message="toast.message.value"
      :duration="2400"
      :color="toast.tone.value === 'error' ? 'danger' : undefined"
      @did-dismiss="toast.open.value = false"
    />
  </ion-page>
</template>

<style scoped>
.ag-pn-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --min-height: 56px;
}
.ag-pn-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-inline: 6px 16px;
}
.ag-pn-title {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 19px;
  font-weight: 600;
  color: var(--ag-ink);
}
.ag-pn-content {
  --background: var(--ag-bg);
}
.ag-pn {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
}
.ag-pn__loading,
.ag-pn__group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ag-pn__heading {
  margin: 4px 0 0;
  font-family: var(--ag-font-ui);
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.ag-pn__search {
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 46px;
  padding-inline: 14px;
  border: 1px solid var(--ag-line);
  border-radius: 23px;
  background: var(--ag-surf);
  color: var(--ag-mut);
}
.ag-pn__search input {
  flex: 1;
  min-inline-size: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
}
.ag-pn__search:focus-within {
  outline: 3px solid var(--ag-pri);
  outline-offset: 1px;
}
</style>
