<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonContent, IonHeader, IonPage, IonToolbar, useIonRouter } from '@ionic/vue';
import { Bell } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import type { PatternSummary } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton, AgChip, AgSkeleton, StatePanel } from '@amigurumi/ui';
import { useSessionStore } from '../../../stores/session.ts';
import IconButton from '../../reader/components/IconButton.vue';
import { useLocaleFormat } from '../../reader/composables/useLocaleFormat.ts';
import { friendlyDate } from '../../reader/lib/dates.ts';
import { useFavorites } from '../../../shared/favorites/useFavorites.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import { useFavoritesList, useProgressList } from '../api.ts';
import LibraryPatternCard from '../components/LibraryPatternCard.vue';
import '../../reader/reader.css';

const { t } = useI18n();
const ionRouter = useIonRouter();
const session = useSessionStore();
const fmt = useLocaleFormat();

const TABS = ['reading', 'saved', 'completed'] as const;
type Tab = (typeof TABS)[number];
const tab = ref<Tab>('reading');
const signedIn = computed(() => session.isSignedIn);

const reading = useProgressList('in-progress', signedIn);
const completed = useProgressList('completed', signedIn);
const saved = useFavoritesList(signedIn);
const favorites = useFavorites();
const toast = useToast();

const active = computed(() => ({ reading, saved, completed })[tab.value]);
const isLoading = computed(() => signedIn.value && active.value.isPending.value);
const isError = computed(() => active.value.isError.value);

interface Row {
  pattern: PatternSummary;
  progress: number | null;
  subtitle: string;
  saved: boolean;
  unavailable: boolean;
}

const dayLabels = computed(() => ({ today: t('time.today'), yesterday: t('time.yesterday') }));
const rows = computed<Row[]>(() => {
  if (tab.value === 'saved') {
    return (saved.data.value?.items ?? []).map((i) => ({
      pattern: i.pattern,
      progress: null,
      subtitle: `${t(`difficulty.${i.pattern.difficulty}`)} · ${t('reader.meta.minRead', { n: fmt.number(i.pattern.readingMinutes) })}`,
      saved: true,
      unavailable: i.pattern.status !== 'published',
    }));
  }
  const source = tab.value === 'reading' ? reading : completed;
  return (source.data.value?.items ?? []).map((i) => ({
    pattern: i.pattern,
    progress: tab.value === 'completed' ? 1 : i.progress.scrollRatio,
    subtitle:
      tab.value === 'completed' && i.progress.completedAt
        ? t('library.completedOn', { date: fmt.date(i.progress.completedAt) })
        : t('library.lastRead', {
            when: friendlyDate(i.progress.lastReadAt, fmt.locale.value, dayLabels.value),
          }),
    saved: false,
    unavailable: i.pattern.status !== 'published',
  }));
});

const empty = computed(() => ({
  title: t(`library.empty.${tab.value}Title`),
  body: t(`library.empty.${tab.value}Body`),
}));

/** Remove an unavailable pattern from "Saved" (the favourites store rolls back on failure). */
async function removeSaved(pattern: PatternSummary): Promise<void> {
  const result = await favorites.toggle(pattern.id);
  if (result.ok) await saved.refetch();
  else toast(t('library.removeSavedFailed'), 'error');
}

function open(pattern: PatternSummary): void {
  ionRouter.push(`/pattern/${pattern.id}`);
}
function refetch(): void {
  void active.value.refetch();
}
</script>

<template>
  <ion-page>
    <ion-header class="ag-flat-header">
      <ion-toolbar class="ag-lib-toolbar">
        <div class="ag-lib-bar">
          <h1 class="ag-lib-title">{{ t('library.title') }}</h1>
          <IconButton :label="t('library.remindersAria')" @click="ionRouter.push('/reminders')">
            <Bell :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </IconButton>
        </div>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ag-lib-content">
      <div class="ag-lib">
        <div class="ag-lib-chips" role="tablist">
          <AgChip
            v-for="key in TABS"
            :key="key"
            role="tab"
            :selected="tab === key"
            :aria-selected="tab === key"
            @click="tab = key"
          >
            {{ t(`library.tabs.${key}`) }}
          </AgChip>
          <AgChip @click="ionRouter.push('/library/notes')">{{ t('library.tabs.notes') }}</AgChip>
        </div>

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
          v-else-if="isLoading"
          class="ag-lib-list"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton v-for="n in 3" :key="n" height="84px" radius="16px" />
        </div>

        <StatePanel
          v-else-if="isError"
          :title="t('state.errorTitle')"
          :body="t('library.loadError')"
        >
          <AgButton @click="refetch">{{ t('actions.retry') }}</AgButton>
        </StatePanel>

        <StatePanel v-else-if="rows.length === 0" :title="empty.title" :body="empty.body">
          <AgButton variant="secondary" @click="ionRouter.push('/tabs/explore')">
            {{ t('library.empty.explore') }}
          </AgButton>
        </StatePanel>

        <ul v-else class="ag-lib-list">
          <li v-for="row in rows" :key="row.pattern.id">
            <LibraryPatternCard
              :pattern="row.pattern"
              :progress="row.progress"
              :percent-label="row.progress === null ? '' : fmt.percent(row.progress)"
              :subtitle="row.subtitle"
              :saved="row.saved"
              :unavailable="row.unavailable"
              @open="open(row.pattern)"
              @remove="removeSaved(row.pattern)"
            />
          </li>
        </ul>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
.ag-lib-toolbar {
  --background: var(--ag-bg);
  --border-width: 0;
  --padding-start: 0;
  --padding-end: 0;
  --min-height: 60px;
}
.ag-lib-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: var(--ag-page-margin) 8px;
}
.ag-lib-title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 24px;
  font-weight: 600;
  color: var(--ag-ink);
}
.ag-lib-content {
  --background: var(--ag-bg);
}
.ag-lib {
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-2) var(--ag-page-margin) var(--ag-space-6);
}
.ag-lib-chips {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-block: 2px;
  scrollbar-width: none;
}
.ag-lib-chips::-webkit-scrollbar {
  display: none;
}
.ag-lib-chips :deep(.ag-chip) {
  flex: none;
}
.ag-lib-chips :deep(.ag-chip.is-selected) {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.ag-lib-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: var(--ag-space-4) 0 0;
  padding: 0;
  list-style: none;
}
</style>
