<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CalendarDays, Check, CircleAlert } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatDate, type LocaleCode } from '@amigurumi/localization';
import { dueState } from '../lib/model.ts';

/** The due date of a note as a chip: neutral, today, tomorrow, overdue (error colour and icon) or done. */
const props = defineProps<{
  dueDate: string;
  completed: boolean;
  today: string;
  locale: LocaleCode;
}>();
const { t } = useI18n();

const state = computed(() =>
  dueState({ dueDate: props.dueDate, completed: props.completed }, props.today),
);
const date = computed(() =>
  formatDate(`${props.dueDate}T00:00`, props.locale, { day: 'numeric', month: 'short' }),
);
const label = computed(() => {
  if (state.value === 'overdue') return t('notebook.card.overdue', { date: date.value });
  if (state.value === 'today') return t('notebook.card.dueToday');
  if (state.value === 'tomorrow') return t('notebook.card.dueTomorrow');
  return t('notebook.card.due', { date: date.value });
});
</script>

<template>
  <span class="nb-due" :class="`is-${state}`" data-testid="due-chip" :data-state="state">
    <CircleAlert
      v-if="state === 'overdue'"
      :size="iconSizes.inline"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <Check
      v-else-if="state === 'done'"
      :size="iconSizes.inline"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <CalendarDays v-else :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    {{ label }}
  </span>
</template>

<style scoped>
.nb-due {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: var(--ag-radius-pill);
  background: color-mix(in srgb, var(--ag-surf) 70%, transparent);
  color: var(--ag-ink2);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
}
.nb-due.is-today {
  background: color-mix(in srgb, var(--ag-warning) 20%, var(--ag-surf));
  color: var(--ag-ink);
}
.nb-due.is-overdue {
  background: color-mix(in srgb, var(--ag-error) 16%, var(--ag-surf));
  color: var(--ag-error);
}
.nb-due.is-done {
  color: var(--ag-success);
}
</style>
