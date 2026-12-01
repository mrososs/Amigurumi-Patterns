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
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import type { HighlightColor, StickyNote } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import { useSessionStore } from '../../../stores/session.ts';
import IconButton from '../../reader/components/IconButton.vue';
import NoteCard from '../../reader/components/NoteCard.vue';
import NoteEditorSheet from '../../reader/components/NoteEditorSheet.vue';
import ProtectionPending from '../../reader/components/ProtectionPending.vue';
import { useProtectionGate } from '../../../native/useProtection.ts';
import { usePageProtectionScope } from '../../reader/composables/usePageProtectionScope.ts';
import { useLocaleFormat } from '../../reader/composables/useLocaleFormat.ts';
import { useToast } from '../../reader/composables/useToast.ts';
import { friendlyDate } from '../../reader/lib/dates.ts';
import { writeErrorKey } from '../../reader/lib/writeErrors.ts';
import { readerLocation } from '../../reader/lib/deepLink.ts';
import { useAllNotes, useKnownPatterns, useNoteMutations } from '../api.ts';
import NoteGroupHeader from '../components/NoteGroupHeader.vue';
import { usePatternLookup } from '../composables/usePatternLookup.ts';
import { groupNotesByPattern } from '../lib/notes.ts';
import type { PatternBrief } from '../lib/patternLookup.ts';
import '../../reader/reader.css';

const { t } = useI18n();
const ionRouter = useIonRouter();
const router = useRouter();
const session = useSessionStore();
const fmt = useLocaleFormat();
const toast = useToast();
// This page quotes pattern text, so it is a protected route (see `meta.protectContent`): quotes stay hidden until native
// screenshot protection is confirmed.
const gate = useProtectionGate();
usePageProtectionScope('my-notes');

const signedIn = computed(() => session.isSignedIn);
const notes = useAllNotes(signedIn);
const known = useKnownPatterns(signedIn);
const mutations = useNoteMutations();

// Titles: the library lists first, then lazily (4 at a time, each once) for patterns that are not in them.
const patternIds = computed(() => [
  ...new Set((notes.data.value?.items ?? []).map((n) => n.patternId)),
]);
const lookup = usePatternLookup(patternIds, known.byId);
const titles = computed(() => {
  const map = new Map<string, PatternBrief>();
  for (const id of patternIds.value) {
    const entry = lookup.resolve(id);
    if (entry?.state === 'ready') map.set(id, entry.pattern);
  }
  return map;
});

const search = ref('');
const groups = computed(() =>
  groupNotesByPattern(notes.data.value?.items ?? [], search.value, titles.value),
);
const total = computed(() => notes.data.value?.items.length ?? 0);
const dayLabels = computed(() => ({ today: t('time.today'), yesterday: t('time.yesterday') }));
const when = (note: StickyNote) => friendlyDate(note.updatedAt, fmt.locale.value, dayLabels.value);

function goBack(): void {
  if (ionRouter.canGoBack()) ionRouter.back();
  else ionRouter.navigate('/tabs/library', 'back', 'replace');
}
function jump(note: StickyNote): void {
  void router.push(
    readerLocation(note.patternId, {
      blockId: note.anchor.blockId,
      start: note.anchor.start,
      end: note.anchor.end,
      annotationId: note.id,
    }),
  );
}

const editing = ref<StickyNote | null>(null);
const removing = ref<StickyNote | null>(null);

async function saveEdit(value: { body: string; color: HighlightColor }): Promise<void> {
  const note = editing.value;
  if (!note) return;
  try {
    await mutations.put.mutateAsync({
      params: { id: note.id },
      body: {
        patternId: note.patternId,
        anchor: note.anchor,
        body: value.body,
        color: value.color,
      },
    });
    editing.value = null;
    toast.show(t('reader.toast.noteSaved'));
  } catch (error) {
    toast.show(t(writeErrorKey(error)), 'error');
  }
}

async function confirmDelete(note: StickyNote): Promise<void> {
  try {
    await mutations.remove.mutateAsync({ params: { id: note.id } });
    toast.show(t('reader.toast.noteDeleted'));
  } catch (error) {
    toast.show(t(writeErrorKey(error)), 'error');
  }
}
const alertButtons = computed(() => [
  { text: t('reader.note.cancel'), role: 'cancel' },
  {
    text: t('reader.note.delete'),
    role: 'destructive',
    handler: () => {
      const note = removing.value;
      if (note) void confirmDelete(note);
    },
  },
]);
</script>

<template>
  <ion-page>
    <ion-header class="ag-flat-header">
      <ion-toolbar class="ag-mn-toolbar">
        <div class="ag-mn-bar">
          <IconButton :label="t('reader.topbar.back')" @click="goBack">
            <ArrowLeft
              class="ag-mirror"
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
          </IconButton>
          <h1 class="ag-mn-title">{{ t('library.notes.title') }}</h1>
          <span class="ag-mn-spacer" aria-hidden="true" />
        </div>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ag-mn-content">
      <div class="ag-mn">
        <StatePanel v-if="!signedIn" :title="t('reader.notes.signIn')">
          <AgButton @click="ionRouter.push('/auth/login')">{{ t('reader.end.signIn') }}</AgButton>
        </StatePanel>

        <ProtectionPending
          v-else-if="!gate.allowed.value"
          :blocked="gate.blocked.value"
          @retry="gate.retry()"
        />

        <div
          v-else-if="notes.isPending.value"
          class="ag-mn__loading"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton height="46px" radius="23px" />
          <AgSkeleton height="110px" radius="14px" />
          <AgSkeleton height="110px" radius="14px" />
        </div>

        <StatePanel
          v-else-if="notes.isError.value"
          :title="t('state.errorTitle')"
          :body="t('library.notes.loadError')"
        >
          <AgButton @click="notes.refetch()">{{ t('actions.retry') }}</AgButton>
        </StatePanel>

        <template v-else>
          <label class="ag-mn__search">
            <Search :size="iconSizes.inline + 3" :stroke-width="ICON_STROKE" aria-hidden="true" />
            <input
              v-model="search"
              type="search"
              :placeholder="t('library.notes.search')"
              :aria-label="t('library.notes.search')"
            />
          </label>

          <StatePanel
            v-if="total === 0"
            :title="t('library.notes.emptyTitle')"
            :body="t('library.notes.emptyBody')"
          />
          <StatePanel v-else-if="groups.length === 0" :title="t('library.notes.noMatch')" />

          <section v-for="group in groups" :key="group.patternId" class="ag-mn__group">
            <NoteGroupHeader
              :entry="lookup.resolve(group.patternId)"
              :count-label="
                t('library.notes.count', { n: fmt.number(group.notes.length) }, group.notes.length)
              "
              @retry="lookup.retry(group.patternId)"
            />
            <div class="ag-mn__cards">
              <NoteCard
                v-for="note in group.notes"
                :key="note.id"
                kind="note"
                :color="note.color"
                :quote="note.anchor.quote"
                :body="note.body"
                :date-label="when(note)"
                :status="
                  lookup.resolve(group.patternId)?.state === 'unavailable' ? 'unavailable' : 'exact'
                "
                :quote-locale="group.pattern?.locale ?? 'en'"
                @jump="jump(note)"
                @edit="editing = note"
                @delete="removing = note"
              />
            </div>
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
      :saving="mutations.put.isPending.value"
      @save="saveEdit"
      @delete="
        () => {
          const note = editing;
          editing = null;
          if (note) removing = note;
        }
      "
      @close="editing = null"
    />
    <ion-alert
      :is-open="removing !== null"
      :header="t('reader.note.deleteTitle')"
      :message="t('reader.note.deleteBody')"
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
.ag-mn-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --min-height: 56px;
}
.ag-mn-bar {
  display: flex;
  align-items: center;
  padding-inline: 6px;
}
.ag-mn-title {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 17px;
  font-weight: 600;
  text-align: center;
  color: var(--ag-ink);
}
.ag-mn-spacer {
  inline-size: var(--ag-target);
}
.ag-mn-content {
  --background: var(--ag-bg);
}
.ag-mn {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
}
.ag-mn__loading,
.ag-mn__cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ag-mn__search {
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
.ag-mn__search input {
  flex: 1;
  min-inline-size: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
}
.ag-mn__search:focus-within {
  outline: 3px solid var(--ag-pri);
  outline-offset: 1px;
}
.ag-mn__group-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-block-end: 8px;
}
.ag-mn__thumb {
  flex: none;
  inline-size: 36px;
  border-radius: 10px;
  overflow: hidden;
}
.ag-mn__group-title {
  flex: 1;
  min-inline-size: 0;
  margin: 0;
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 800;
  color: var(--ag-ink);
}
</style>
