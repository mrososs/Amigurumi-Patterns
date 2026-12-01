<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { IonContent, IonHeader, IonPage, IonToast, IonToolbar, useIonRouter } from '@ionic/vue';
import { ArrowLeft, Plus } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import type { Reminder } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import { useSessionStore } from '../../../stores/session.ts';
import IconButton from '../../reader/components/IconButton.vue';
import { useLocaleFormat } from '../../reader/composables/useLocaleFormat.ts';
import { useToast } from '../../reader/composables/useToast.ts';
import { useKnownPatterns, useReminderMutations, useRemindersList } from '../api.ts';
import NotebookReminderRow from '../components/NotebookReminderRow.vue';
import ReminderRow from '../components/ReminderRow.vue';
import ReminderSheet from '../components/ReminderSheet.vue';
import {
  draftFromReminder,
  newDraft,
  validateReminder,
  type ReminderDraft,
  type ReminderInput,
} from '../lib/reminders.ts';
import '../../reader/reader.css';

const { t } = useI18n();
const ionRouter = useIonRouter();
const router = useRouter();
const session = useSessionStore();
const fmt = useLocaleFormat();
const toast = useToast();

const signedIn = computed(() => session.isSignedIn);
const reminders = useRemindersList(signedIn);
const known = useKnownPatterns(signedIn);
const mutations = useReminderMutations();

const sheet = reactive<{ open: boolean; id: string | null; initial: ReminderDraft }>({
  open: false,
  id: null,
  initial: newDraft(new Date()),
});
/** Switch state shown immediately while the update is in flight. */
const optimistic = ref<Record<string, boolean>>({});

const items = computed(() =>
  (reminders.data.value?.items ?? []).map((r) => ({
    ...r,
    enabled: optimistic.value[r.id] ?? r.enabled,
  })),
);
const saving = computed(() => mutations.create.isPending.value || mutations.update.isPending.value);

function goBack(): void {
  if (ionRouter.canGoBack()) ionRouter.back();
  else ionRouter.navigate('/tabs/library', 'back', 'replace');
}
function openCreate(): void {
  Object.assign(sheet, { open: true, id: null, initial: newDraft(new Date()) });
}
function openEdit(reminder: Reminder): void {
  Object.assign(sheet, { open: true, id: reminder.id, initial: draftFromReminder(reminder) });
}

async function save(input: ReminderInput): Promise<void> {
  try {
    if (sheet.id) await mutations.update.mutateAsync({ params: { id: sheet.id }, body: input });
    else await mutations.create.mutateAsync({ body: input });
    sheet.open = false;
    toast.show(t('library.reminders.saved'));
  } catch {
    toast.show(t('library.reminders.saveFailed'), 'error');
  }
}

async function remove(): Promise<void> {
  const id = sheet.id;
  if (!id) return;
  try {
    await mutations.remove.mutateAsync({ params: { id } });
    sheet.open = false;
    toast.show(t('library.reminders.deleted'));
  } catch {
    toast.show(t('library.reminders.saveFailed'), 'error');
  }
}

async function toggle(reminder: Reminder, enabled: boolean): Promise<void> {
  // Notebook reminders belong to their note (the server would answer 409): never send a change from here.
  if (reminder.notebookNoteId) return;
  const checked = validateReminder({ ...draftFromReminder(reminder), enabled }, reminder.timezone);
  if (!checked.ok) {
    toast.show(t('library.reminders.errors.generic'), 'error');
    return;
  }
  optimistic.value = { ...optimistic.value, [reminder.id]: enabled };
  try {
    await mutations.update.mutateAsync({ params: { id: reminder.id }, body: checked.input });
  } catch {
    toast.show(t('library.reminders.saveFailed'), 'error');
  } finally {
    optimistic.value = Object.fromEntries(
      Object.entries(optimistic.value).filter(([id]) => id !== reminder.id),
    );
  }
}
</script>

<template>
  <ion-page>
    <ion-header class="ag-flat-header">
      <ion-toolbar class="ag-rem-toolbar">
        <div class="ag-rem-bar">
          <IconButton :label="t('reader.topbar.back')" @click="goBack">
            <ArrowLeft
              class="ag-mirror"
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
          </IconButton>
          <h1 class="ag-rem-title">{{ t('library.reminders.title') }}</h1>
          <IconButton v-if="signedIn" :label="t('library.reminders.add')" @click="openCreate">
            <Plus :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </IconButton>
          <span v-else class="ag-rem-spacer" aria-hidden="true" />
        </div>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ag-rem-content">
      <div class="ag-rem">
        <p class="ag-rem__intro">{{ t('library.reminders.intro') }}</p>
        <p class="ag-rem__notice" role="note">{{ t('library.reminders.notice') }}</p>

        <StatePanel
          v-if="!signedIn"
          :title="t('library.guest.title')"
          :body="t('library.guest.body')"
        >
          <AgButton @click="ionRouter.push('/auth/login')">{{
            t('library.guest.action')
          }}</AgButton>
        </StatePanel>

        <div
          v-else-if="reminders.isPending.value"
          class="ag-rem__list"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton v-for="n in 3" :key="n" height="76px" radius="16px" />
        </div>

        <StatePanel
          v-else-if="reminders.isError.value"
          :title="t('state.errorTitle')"
          :body="t('library.reminders.loadError')"
        >
          <AgButton @click="reminders.refetch()">{{ t('actions.retry') }}</AgButton>
        </StatePanel>

        <StatePanel
          v-else-if="items.length === 0"
          :title="t('library.reminders.emptyTitle')"
          :body="t('library.reminders.emptyBody')"
        >
          <AgButton @click="openCreate">{{ t('library.reminders.add') }}</AgButton>
        </StatePanel>

        <ul v-else class="ag-rem__list">
          <li v-for="reminder in items" :key="reminder.id">
            <!-- Reminders of notebook notes are read-only here: they are managed through the note. -->
            <NotebookReminderRow
              v-if="reminder.notebookNoteId"
              :reminder="reminder"
              :locale="fmt.locale.value"
              @open="router.push(`/notebook/${$event}`)"
            />
            <ReminderRow
              v-else
              :reminder="reminder"
              :pattern="reminder.patternId ? known.byId.value.get(reminder.patternId) : undefined"
              :locale="fmt.locale.value"
              @edit="openEdit(reminder)"
              @toggle="toggle(reminder, $event)"
            />
          </li>
        </ul>
      </div>
    </ion-content>

    <ReminderSheet
      :open="sheet.open"
      :mode="sheet.id ? 'edit' : 'create'"
      :initial="sheet.initial"
      :patterns="known.list.value"
      :locale="fmt.locale.value"
      :saving="saving"
      @save="save"
      @delete="remove"
      @close="sheet.open = false"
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
.ag-rem-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --min-height: 56px;
}
.ag-rem-bar {
  display: flex;
  align-items: center;
  padding-inline: 6px;
}
.ag-rem-title {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 17px;
  font-weight: 600;
  text-align: center;
  color: var(--ag-ink);
}
.ag-rem-spacer {
  inline-size: var(--ag-target);
}
.ag-rem-content {
  --background: var(--ag-bg);
}
.ag-rem {
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: 0 var(--ag-page-margin) calc(var(--ag-space-10) + var(--ag-safe-bottom));
  font-family: var(--ag-font-ui);
}
.ag-rem__intro {
  margin: 6px 0 0;
  color: var(--ag-mut);
  font-size: 13.5px;
  line-height: 1.5;
}
.ag-rem__notice {
  margin: 10px 0 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.5;
}
.ag-rem__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: var(--ag-space-4) 0 0;
  padding: 0;
  list-style: none;
}
</style>
