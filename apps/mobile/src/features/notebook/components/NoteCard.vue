<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Bell, Check, Pin } from '@lucide/vue';
import type { NotebookNote } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatDate, formatNumber, formatTime, type LocaleCode } from '@amigurumi/localization';
import { ProgressBar } from '@amigurumi/ui';
import { checklistProgress, snippet } from '../lib/model.ts';
import type { SyncStatus } from '../lib/noteSync.ts';
import DueChip from './DueChip.vue';
import SyncBadge from './SyncBadge.vue';

/**
 * A note as a sticky-note card: colour from the highlight tokens, title, a short preview, checklist progress, due date
 * (overdue in the error colour), category, pin and reminder. The whole card opens the note; the sync badge is separate.
 */
const props = defineProps<{
  note: NotebookNote;
  status: SyncStatus;
  today: string;
  locale: LocaleCode;
}>();
const emit = defineEmits<{ open: []; retry: []; resolve: [] }>();
const { t } = useI18n();

const title = computed(() => props.note.title.trim() || t('notebook.card.untitled'));
const preview = computed(() => snippet(props.note, 140, props.locale === 'ar' ? ' ، ' : ' · '));
const progress = computed(() => checklistProgress(props.note));
const counts = computed(() =>
  progress.value
    ? {
        done: formatNumber(progress.value.done, props.locale),
        total: formatNumber(progress.value.total, props.locale),
      }
    : { done: '', total: '' },
);
const reminderText = computed(() => {
  const reminder = props.note.reminder;
  if (!reminder) return '';
  return t('notebook.card.reminder', {
    date: formatDate(`${reminder.date}T00:00`, props.locale, { day: 'numeric', month: 'short' }),
    time: formatTime(`${reminder.date}T${reminder.time}`, props.locale),
  });
});
</script>

<template>
  <article
    class="nb-card"
    :class="[`is-${note.color}`, { 'is-completed': note.completed }]"
    data-testid="note-card"
    :data-note-id="note.id"
  >
    <button
      type="button"
      class="nb-card__main"
      :aria-label="`${t('notebook.card.open')}: ${title}`"
      @click="emit('open')"
    >
      <span class="nb-card__top">
        <span class="nb-card__category">{{ t(`notebook.categories.${note.category}`) }}</span>
        <span v-if="note.pinned" class="nb-card__pin" data-testid="card-pin">
          <Pin :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          <span class="mb-sr-only">{{ t('notebook.card.pinned') }}</span>
        </span>
      </span>
      <span class="nb-card__title">{{ title }}</span>
      <span v-if="note.customerName" class="nb-card__customer">
        {{ t('notebook.card.customer', { name: note.customerName }) }}
      </span>
      <span v-if="preview" class="nb-card__snippet">{{ preview }}</span>
      <span v-if="progress" class="nb-card__progress" data-testid="card-progress">
        <ProgressBar
          :value="progress.ratio"
          :label="t('notebook.card.progressLabel', counts)"
          class="nb-card__bar"
        />
        <span class="nb-card__count" aria-hidden="true">
          {{ t('notebook.card.progress', counts) }}
        </span>
      </span>
      <span v-if="note.dueDate || reminderText || note.completed" class="nb-card__meta">
        <DueChip
          v-if="note.dueDate"
          :due-date="note.dueDate"
          :completed="note.completed"
          :today="today"
          :locale="locale"
        />
        <span v-if="note.completed" class="nb-card__done" data-testid="card-completed">
          <Check :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('notebook.card.completed') }}
        </span>
        <span v-if="reminderText" class="nb-card__reminder">
          <Bell :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ reminderText }}
        </span>
      </span>
    </button>
    <SyncBadge :status="status" @retry="emit('retry')" @resolve="emit('resolve')" />
  </article>
</template>

<style scoped>
.nb-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  border: 1px solid var(--ag-line);
  box-shadow: var(--ag-e1);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
}
.nb-card.is-yellow {
  background: var(--ag-hl-yellow);
}
.nb-card.is-pink {
  background: var(--ag-hl-pink);
}
.nb-card.is-green {
  background: var(--ag-hl-green);
}
.nb-card.is-blue {
  background: var(--ag-hl-blue);
}
.nb-card.is-lilac {
  background: var(--ag-hl-lilac);
}
.nb-card:not(.is-default) {
  border-color: transparent;
}
.nb-card.is-completed .nb-card__title {
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}
.nb-card__main {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  min-block-size: var(--ag-target);
  padding: 10px 12px;
  border: 0;
  border-radius: var(--ag-radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.nb-card__main:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -2px;
}
.nb-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ag-ink2);
  font-size: 12px;
  font-weight: 700;
}
.nb-card__pin {
  display: inline-flex;
  color: var(--ag-pri-d);
}
.nb-card__title {
  font-family: var(--ag-font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.nb-card__customer {
  color: var(--ag-ink2);
  font-size: 13px;
  font-weight: 600;
}
.nb-card__snippet {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--ag-ink2);
  font-size: 13.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.nb-card__progress {
  display: flex;
  align-items: center;
  gap: 10px;
}
.nb-card__bar {
  flex: 1;
}
.nb-card__bar {
  block-size: 6px;
  border-radius: var(--ag-radius-pill);
  background: color-mix(in srgb, var(--ag-ink) 14%, transparent);
}
.nb-card__bar :deep(.ag-progress__bar) {
  border-radius: var(--ag-radius-pill);
}
.nb-card__count {
  color: var(--ag-ink2);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
.nb-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}
.nb-card__done,
.nb-card__reminder {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ag-ink2);
  font-size: 12px;
  font-weight: 700;
}
.nb-card__done {
  color: var(--ag-success);
}
</style>
