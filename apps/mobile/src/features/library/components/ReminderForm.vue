<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { PatternSummary } from '@amigurumi/contracts';
import { formatDate, type LocaleCode } from '@amigurumi/localization';
import {
  localTimezone,
  quickSlots,
  validateReminder,
  type ReminderDraft,
  type ReminderErrors,
  type ReminderInput,
  type ReminderRepeat,
} from '../lib/reminders.ts';

/**
 * Reminder editor body (design 26 "New reminder"): linked pattern, text, quick times, custom date and time, repeat
 * (once, daily, weekly with weekdays). It validates with the contract's `ReminderInputSchema` before it emits `save`.
 */
const props = defineProps<{
  initial: ReminderDraft;
  patterns: readonly PatternSummary[];
  locale: LocaleCode;
  mode: 'create' | 'edit';
  saving?: boolean;
  /** Fixed "now" for the quick options (tests); defaults to the real time. */
  now?: Date;
}>();
const emit = defineEmits<{
  save: [input: ReminderInput];
  cancel: [];
  delete: [];
}>();
const { t } = useI18n();

const draft = ref<ReminderDraft>({ ...props.initial, weekdays: [...props.initial.weekdays] });
const errors = ref<ReminderErrors>({});
let autoTitle = props.initial.title;

watch(
  () => props.initial,
  (next) => {
    draft.value = { ...next, weekdays: [...next.weekdays] };
    errors.value = {};
    autoTitle = next.title;
  },
);

const slots = computed(() => quickSlots(props.now ?? new Date()));
const weekdayLabels = computed(() =>
  Array.from({ length: 7 }, (_, i) => ({
    day: i,
    short: formatDate(new Date(2026, 0, 4 + i), props.locale, { weekday: 'short' }),
    full: formatDate(new Date(2026, 0, 4 + i), props.locale, { weekday: 'long' }),
  })),
);
const REPEATS: readonly ReminderRepeat[] = ['once', 'daily', 'weekly'];

function selectedSlot(key: string): boolean {
  const slot = slots.value.find((s) => s.key === key);
  return (
    !!slot &&
    draft.value.repeat === 'once' &&
    draft.value.date === slot.date &&
    draft.value.time === slot.time
  );
}
function pickSlot(key: 'tonight' | 'tomorrow' | 'weekend'): void {
  const slot = slots.value.find((s) => s.key === key);
  if (!slot?.available) return;
  draft.value.repeat = 'once';
  draft.value.date = slot.date;
  draft.value.time = slot.time;
}
function toggleDay(day: number): void {
  const days = new Set(draft.value.weekdays);
  if (days.has(day)) days.delete(day);
  else days.add(day);
  draft.value.weekdays = [...days].sort((a, b) => a - b);
}
function onPattern(event: Event): void {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement)) return;
  const id = select.value === '' ? null : select.value;
  draft.value.patternId = id;
  const pattern = props.patterns.find((p) => p.id === id);
  // Suggest a title unless the reader already wrote their own.
  if (pattern && (draft.value.title === '' || draft.value.title === autoTitle)) {
    autoTitle = t('library.reminders.titleFor', { title: pattern.title });
    draft.value.title = autoTitle;
  }
}

function submit(): void {
  const result = validateReminder(draft.value, localTimezone());
  errors.value = result.ok ? {} : result.errors;
  if (result.ok) emit('save', result.input);
}
const errorList = computed(() =>
  (['title', 'date', 'time', 'weekdays', 'generic'] as const)
    .filter((key) => errors.value[key])
    .map((key) => t(`library.reminders.errors.${key}`)),
);
</script>

<template>
  <form class="ag-rf" novalidate @submit.prevent="submit">
    <div class="ag-rf__field">
      <label class="ag-rf__label" for="ag-rf-pattern">{{ t('library.reminders.pattern') }}</label>
      <select
        id="ag-rf-pattern"
        class="ag-rf__control"
        :value="draft.patternId ?? ''"
        @change="onPattern"
      >
        <option value="">{{ t('library.reminders.noPattern') }}</option>
        <option v-for="pattern in patterns" :key="pattern.id" :value="pattern.id">
          {{ pattern.title }}
        </option>
      </select>
    </div>

    <div class="ag-rf__field">
      <label class="ag-rf__label" for="ag-rf-title">{{ t('library.reminders.titleLabel') }}</label>
      <input
        id="ag-rf-title"
        v-model="draft.title"
        class="ag-rf__control"
        :class="{ 'is-invalid': errors.title }"
        type="text"
        maxlength="120"
        :placeholder="t('library.reminders.titlePlaceholder')"
        :aria-invalid="errors.title === true"
      />
    </div>

    <div>
      <div class="ag-rf__label">{{ t('library.reminders.remindMe') }}</div>
      <div class="ag-rf__slots">
        <button
          v-for="slot in slots"
          :key="slot.key"
          type="button"
          class="ag-rf__slot"
          :class="{ 'is-on': selectedSlot(slot.key) }"
          :aria-pressed="selectedSlot(slot.key)"
          :disabled="!slot.available"
          @click="pickSlot(slot.key)"
        >
          <span>{{ t(`library.reminders.${slot.key}`) }}</span>
          <span class="ag-rf__slot-time">{{
            formatDate(new Date(`2000-01-01T${slot.time}`), locale, {
              hour: 'numeric',
              minute: '2-digit',
            })
          }}</span>
        </button>
      </div>
    </div>

    <div class="ag-rf__row">
      <div v-if="draft.repeat === 'once'" class="ag-rf__field">
        <label class="ag-rf__label" for="ag-rf-date">{{ t('library.reminders.customDate') }}</label>
        <input
          id="ag-rf-date"
          v-model="draft.date"
          class="ag-rf__control"
          :class="{ 'is-invalid': errors.date }"
          type="date"
          :aria-invalid="errors.date === true"
        />
      </div>
      <div class="ag-rf__field">
        <label class="ag-rf__label" for="ag-rf-time">{{ t('library.reminders.customTime') }}</label>
        <input
          id="ag-rf-time"
          v-model="draft.time"
          class="ag-rf__control"
          :class="{ 'is-invalid': errors.time }"
          type="time"
          :aria-invalid="errors.time === true"
        />
      </div>
    </div>

    <div>
      <div id="ag-rf-repeat" class="ag-rf__label">{{ t('library.reminders.repeat') }}</div>
      <div class="ag-rf__seg" role="radiogroup" aria-labelledby="ag-rf-repeat">
        <button
          v-for="option in REPEATS"
          :key="option"
          type="button"
          role="radio"
          class="ag-rf__seg-btn"
          :class="{ 'is-on': draft.repeat === option }"
          :aria-checked="draft.repeat === option"
          @click="draft.repeat = option"
        >
          {{ t(`library.reminders.repeatOptions.${option}`) }}
        </button>
      </div>
    </div>

    <div v-if="draft.repeat === 'weekly'">
      <div id="ag-rf-days" class="ag-rf__label">{{ t('library.reminders.weekdays') }}</div>
      <div class="ag-rf__days" role="group" aria-labelledby="ag-rf-days">
        <button
          v-for="day in weekdayLabels"
          :key="day.day"
          type="button"
          class="ag-rf__day"
          :class="{ 'is-on': draft.weekdays.includes(day.day) }"
          :aria-pressed="draft.weekdays.includes(day.day)"
          :aria-label="day.full"
          @click="toggleDay(day.day)"
        >
          {{ day.short }}
        </button>
      </div>
    </div>

    <ul v-if="errorList.length > 0" class="ag-rf__errors" role="alert">
      <li v-for="message in errorList" :key="message">{{ message }}</li>
    </ul>

    <div class="ag-rf__actions">
      <button type="button" class="ag-rf__btn" @click="emit('cancel')">
        {{ t('library.reminders.cancel') }}
      </button>
      <button type="submit" class="ag-rf__btn is-primary" :disabled="saving">
        {{ t('library.reminders.save') }}
      </button>
    </div>
    <button v-if="mode === 'edit'" type="button" class="ag-rf__delete" @click="emit('delete')">
      {{ t('library.reminders.delete') }}
    </button>
  </form>
</template>

<style scoped>
.ag-rf {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
  font-family: var(--ag-font-ui);
}
.ag-rf__field {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-inline-size: 0;
}
.ag-rf__label {
  margin-block-end: 6px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.ag-rf__field .ag-rf__label {
  margin-block-end: 0;
}
.ag-rf__control {
  inline-size: 100%;
  min-block-size: var(--ag-target);
  padding-inline: 14px;
  border: 1.5px solid var(--ag-line2);
  border-radius: 12px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15px;
}
.ag-rf__control.is-invalid {
  border-color: var(--ag-error);
}
.ag-rf__control:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.ag-rf__row {
  display: flex;
  gap: 10px;
}
.ag-rf__slots {
  display: flex;
  gap: 8px;
}
.ag-rf__slot {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-block-size: 64px;
  border: 1.5px solid var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font-family: var(--ag-font-ui);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.ag-rf__slot.is-on {
  border-color: var(--ag-pri);
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.ag-rf__slot:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ag-rf__slot-time {
  font-size: 11.5px;
  font-weight: 500;
  opacity: 0.8;
}
.ag-rf__seg {
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: var(--ag-sunk);
}
.ag-rf__seg-btn {
  flex: 1;
  min-block-size: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ag-mut);
  font-family: var(--ag-font-ui);
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-rf__seg-btn.is-on {
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: 0 1px 2px rgba(43, 31, 30, 0.14);
}
.ag-rf__days {
  display: flex;
  gap: 4px;
}
.ag-rf__day {
  flex: 1;
  min-inline-size: 0;
  min-block-size: 44px;
  padding: 0;
  border: 1px solid var(--ag-line2);
  border-radius: 22px;
  background: var(--ag-surf);
  color: var(--ag-ink2);
  font-family: var(--ag-font-ui);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.ag-rf__day.is-on {
  border-color: var(--ag-ink);
  background: var(--ag-ink);
  color: var(--ag-bg);
}
.ag-rf__errors {
  margin: 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
  color: var(--ag-error);
  font-size: 13px;
  font-weight: 600;
  list-style: none;
}
.ag-rf__actions {
  display: flex;
  gap: 10px;
}
.ag-rf__btn {
  flex: 1;
  min-block-size: var(--ag-target);
  padding-inline: 20px;
  border: 1px solid var(--ag-line2);
  border-radius: 24px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.ag-rf__btn.is-primary {
  flex: 1.4;
  border-color: var(--ag-pri);
  background: var(--ag-pri);
  color: var(--ag-onpri);
}
.ag-rf__btn:disabled {
  opacity: 0.5;
}
.ag-rf__delete {
  min-block-size: var(--ag-target);
  border: 0;
  background: transparent;
  color: var(--ag-error);
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-rf__seg-btn:focus-visible,
.ag-rf__slot:focus-visible,
.ag-rf__day:focus-visible,
.ag-rf__btn:focus-visible,
.ag-rf__delete:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
