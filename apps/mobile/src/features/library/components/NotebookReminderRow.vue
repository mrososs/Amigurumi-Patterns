<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CalendarClock, ChevronRight, NotebookPen } from '@lucide/vue';
import type { Reminder } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatDate, formatTime, type LocaleCode } from '@amigurumi/localization';

/**
 * A reminder that belongs to a My Notebook note. READ-ONLY here: it is changed or removed through the note (the server
 * answers 409 if a client tries to edit or delete it), so there is no switch and no edit action, only a link to the note.
 */
const props = defineProps<{ reminder: Reminder; locale: LocaleCode }>();
const emit = defineEmits<{ open: [noteId: string] }>();
const { t } = useI18n();

const schedule = computed(() => {
  const r = props.reminder;
  const time = formatTime(`${r.date ?? '1970-01-01'}T${r.time}`, props.locale);
  if (!r.date) return time;
  const date = formatDate(`${r.date}T00:00`, props.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return t('library.reminders.once', { date, time });
});
</script>

<template>
  <div class="ag-nrr" :class="{ 'is-off': !reminder.enabled }" data-testid="notebook-reminder-row">
    <button
      type="button"
      class="ag-nrr__main"
      :aria-label="`${t('library.reminders.notebook.open')}: ${reminder.title}`"
      data-testid="notebook-reminder-open"
      @click="reminder.notebookNoteId && emit('open', reminder.notebookNoteId)"
    >
      <span class="ag-nrr__icon" aria-hidden="true">
        <NotebookPen :size="iconSizes.default" :stroke-width="ICON_STROKE" />
      </span>
      <span class="ag-nrr__text">
        <span class="ag-nrr__badge">{{ t('library.reminders.notebook.badge') }}</span>
        <span class="ag-nrr__title">{{ reminder.title }}</span>
        <span class="ag-nrr__when">
          <CalendarClock
            :size="iconSizes.inline - 2"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          {{
            reminder.enabled ? schedule : `${schedule} · ${t('library.reminders.notebook.paused')}`
          }}
        </span>
        <span class="ag-nrr__hint">{{ t('library.reminders.notebook.managed') }}</span>
      </span>
      <ChevronRight
        class="mb-flip"
        :size="iconSizes.default"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<style scoped>
.ag-nrr {
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  font-family: var(--ag-font-ui);
}
.ag-nrr.is-off .ag-nrr__text {
  opacity: 0.75;
}
.ag-nrr__main {
  display: flex;
  align-items: center;
  gap: 12px;
  inline-size: 100%;
  min-block-size: 64px;
  padding: 10px 12px;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  text-align: start;
  cursor: pointer;
}
.ag-nrr__main:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
  border-radius: var(--ag-radius-lg);
}
.ag-nrr__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  inline-size: 44px;
  block-size: 44px;
  border-radius: var(--ag-radius-pill);
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.ag-nrr__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-inline-size: 0;
}
.ag-nrr__badge {
  color: var(--ag-pri-d);
  font-size: 11.5px;
  font-weight: 800;
}
.ag-nrr__title {
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.ag-nrr__when {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ag-mut);
  font-size: 12.5px;
}
.ag-nrr__hint {
  color: var(--ag-mut);
  font-size: 12px;
  line-height: 1.4;
}
</style>
