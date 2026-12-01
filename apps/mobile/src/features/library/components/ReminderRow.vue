<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CalendarClock } from '@lucide/vue';
import type { PatternSummary, Reminder } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { formatDate, formatTime, type LocaleCode } from '@amigurumi/localization';
import { PhotoImage } from '@amigurumi/ui';
import { imageSource } from '../../reader/lib/media.ts';
import { timeToDate, toLocalDate } from '../lib/reminders.ts';

/** One reminder (design 26): cover, text, schedule line and an on/off switch. Tapping the row edits it. */
const props = defineProps<{
  reminder: Reminder;
  pattern: PatternSummary | undefined;
  locale: LocaleCode;
  /** Fixed "now" (tests); defaults to the real time. */
  now?: Date;
}>();
const emit = defineEmits<{ edit: []; toggle: [enabled: boolean] }>();
const { t } = useI18n();

const cover = computed(() =>
  imageSource(
    props.pattern?.cover,
    props.pattern?.locale ?? props.locale,
    props.reminder.title,
    480,
  ),
);

const schedule = computed(() => {
  const r = props.reminder;
  if (!r.enabled) return t('library.reminders.off');
  const time = formatTime(timeToDate(r.time), props.locale);
  if (r.repeat === 'daily') return t('library.reminders.daily', { time });
  if (r.repeat === 'weekly') {
    const days = new Intl.ListFormat(props.locale, { style: 'narrow', type: 'unit' }).format(
      r.weekdays.map((d) =>
        formatDate(new Date(2026, 0, 4 + d), props.locale, { weekday: 'short' }),
      ),
    );
    return t('library.reminders.weekly', { days, time });
  }
  const now = props.now ?? new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let day = r.date
    ? formatDate(`${r.date}T00:00`, props.locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : '';
  if (r.date === toLocalDate(now)) day = t('time.today');
  else if (r.date === toLocalDate(tomorrow)) day = t('library.reminders.tomorrow');
  return t('library.reminders.once', { date: day, time });
});
</script>

<template>
  <div class="ag-rr" :class="{ 'is-off': !reminder.enabled }">
    <button
      type="button"
      class="ag-rr__main"
      :aria-label="`${t('library.reminders.edit')}: ${reminder.title}`"
      @click="emit('edit')"
    >
      <span class="ag-rr__thumb">
        <PhotoImage :src="cover?.src" :alt="cover?.alt ?? ''" ratio="1 / 1" position="50% 40%" />
      </span>
      <span class="ag-rr__text">
        <span class="ag-rr__title">{{ reminder.title }}</span>
        <span class="ag-rr__when">
          <CalendarClock
            :size="iconSizes.inline - 2"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
          {{ schedule }}
        </span>
      </span>
    </button>
    <button
      type="button"
      role="switch"
      class="ag-rr__switch"
      :aria-checked="reminder.enabled"
      :aria-label="`${t('library.reminders.toggleAria')}: ${reminder.title}`"
      @click="emit('toggle', !reminder.enabled)"
    >
      <span class="ag-rr__track" :class="{ 'is-on': reminder.enabled }"
        ><span class="ag-rr__knob"
      /></span>
    </button>
  </div>
</template>

<style scoped>
.ag-rr {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-inline: 12px 6px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  font-family: var(--ag-font-ui);
}
.ag-rr.is-off .ag-rr__main {
  opacity: 0.7;
}
.ag-rr__main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-inline-size: 0;
  min-block-size: 64px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
}
.ag-rr__thumb {
  flex: none;
  inline-size: 52px;
  border-radius: var(--ag-radius-md);
  overflow: hidden;
}
.ag-rr__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-inline-size: 0;
}
.ag-rr__title {
  color: var(--ag-ink);
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.35;
}
.ag-rr__when {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ag-mut);
  font-size: 12.5px;
}
.ag-rr__switch {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  inline-size: 64px;
  block-size: var(--ag-target);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.ag-rr__track {
  display: flex;
  align-items: center;
  inline-size: 48px;
  block-size: 28px;
  padding: 3px;
  border-radius: 14px;
  background: var(--ag-line2);
  transition: background 120ms;
}
.ag-rr__track.is-on {
  background: var(--ag-pri);
  justify-content: flex-end;
}
.ag-rr__knob {
  inline-size: 22px;
  block-size: 22px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
}
.ag-rr__main:focus-visible,
.ag-rr__switch:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
  border-radius: 14px;
}
@media (prefers-reduced-motion: reduce) {
  .ag-rr__track {
    transition: none;
  }
}
</style>
