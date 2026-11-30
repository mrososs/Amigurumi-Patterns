<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { HighlightColor } from '@amigurumi/contracts';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';
import { NOTE_MAX } from '../lib/limits.ts';
import ColorPicker from './ColorPicker.vue';

const props = defineProps<{
  quote: string;
  initialBody: string;
  initialColor: HighlightColor;
  locale: LocaleCode;
  saving?: boolean;
}>();
const emit = defineEmits<{
  save: [value: { body: string; color: HighlightColor }];
  cancel: [];
}>();
const { t } = useI18n();

const body = ref(props.initialBody);
const color = ref<HighlightColor>(props.initialColor);
const touched = ref(false);

watch(
  () => [props.initialBody, props.initialColor] as const,
  ([nextBody, nextColor]) => {
    body.value = nextBody;
    color.value = nextColor;
    touched.value = false;
  },
);

const trimmed = computed(() => body.value.trim());
const tooLong = computed(() => body.value.length > NOTE_MAX);
const error = computed(() => {
  if (tooLong.value) return t('reader.note.tooLong', { max: formatNumber(NOTE_MAX, props.locale) });
  if (touched.value && trimmed.value.length === 0) return t('reader.note.emptyError');
  return null;
});
const counter = computed(() =>
  t('reader.note.counter', {
    count: formatNumber(body.value.length, props.locale),
    max: formatNumber(NOTE_MAX, props.locale),
  }),
);
const canSave = computed(() => trimmed.value.length > 0 && !tooLong.value && !props.saving);

function submit(): void {
  touched.value = true;
  if (!canSave.value) return;
  emit('save', { body: trimmed.value, color: color.value });
}
</script>

<template>
  <form class="ag-note-form" novalidate @submit.prevent="submit">
    <blockquote class="ag-note-form__quote">
      <span class="ag-note-form__mark" :style="{ background: `var(--ag-hl-${color})` }">{{
        quote
      }}</span>
    </blockquote>

    <div class="ag-note-form__field">
      <label class="ag-note-form__label" for="ag-note-body">{{ t('reader.note.yourNote') }}</label>
      <textarea
        id="ag-note-body"
        v-model="body"
        class="ag-note-form__input"
        :class="{ 'is-invalid': error !== null }"
        rows="4"
        :placeholder="t('reader.note.placeholder')"
        :aria-invalid="error !== null"
        aria-describedby="ag-note-hint"
        @blur="touched = true"
      />
      <p
        id="ag-note-hint"
        class="ag-note-form__hint"
        :class="{ 'is-error': error !== null }"
        :role="error ? 'alert' : undefined"
      >
        {{ error ?? counter }}
      </p>
    </div>

    <div>
      <div class="ag-note-form__label">{{ t('reader.note.colour') }}</div>
      <ColorPicker v-model="color" :dot="34" />
    </div>

    <div class="ag-note-form__actions">
      <button type="button" class="ag-note-form__btn" @click="emit('cancel')">
        {{ t('reader.note.cancel') }}
      </button>
      <button type="submit" class="ag-note-form__btn is-primary" :disabled="!canSave">
        {{ t('reader.note.save') }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.ag-note-form {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
}
.ag-note-form__quote {
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--ag-sunk);
  color: var(--ag-ink2);
  font-size: 15px;
  line-height: 1.6;
  max-block-size: 8.5em;
  overflow-y: auto;
}
.ag-note-form__mark {
  padding: 1px 2px;
  border-radius: 4px;
  color: var(--ag-ink);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.ag-note-form__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ag-note-form__label {
  margin-block-end: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.ag-note-form__field .ag-note-form__label {
  margin-block-end: 0;
}
.ag-note-form__input {
  inline-size: 100%;
  min-block-size: 96px;
  padding: 12px 14px;
  resize: vertical;
  border: 1.5px solid var(--ag-pri);
  border-radius: 12px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15px;
  line-height: 1.5;
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.ag-note-form__input::placeholder {
  color: var(--ag-mut);
}
.ag-note-form__input.is-invalid {
  border-color: var(--ag-error);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ag-error) 18%, transparent);
}
.ag-note-form__input:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.ag-note-form__hint {
  margin: 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.ag-note-form__hint.is-error {
  color: var(--ag-error);
  font-weight: 600;
}
.ag-note-form__actions {
  display: flex;
  gap: 10px;
}
.ag-note-form__btn {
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
.ag-note-form__btn.is-primary {
  flex: 1.4;
  border-color: var(--ag-pri);
  background: var(--ag-pri);
  color: var(--ag-onpri);
}
.ag-note-form__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.ag-note-form__btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
