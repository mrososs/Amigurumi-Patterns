<script setup lang="ts">
import { computed, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { useFormat } from '../composables/useFormat.ts';

const props = defineProps<{
  label: string;
  hint?: string;
  error?: string | null | undefined;
  /** Marks the field as optional in the label (required is the default expectation). */
  optional?: boolean;
  /** Character counter: shown under the field, turns red when over the limit. */
  counter?: { count: number; max: number } | undefined;
}>();

defineSlots<{
  default(props: { id: string; describedby: string | undefined; invalid: boolean }): unknown;
}>();

const { t } = useI18n();
const fmt = useFormat();
const id = useId();
const hintId = `${id}-hint`;
const errorId = `${id}-error`;
const counterId = `${id}-counter`;

const describedby = computed(() => {
  const ids = [
    props.hint ? hintId : null,
    props.counter ? counterId : null,
    props.error ? errorId : null,
  ].filter((v): v is string => v !== null);
  return ids.length ? ids.join(' ') : undefined;
});
</script>

<template>
  <div class="adm-field">
    <label :for="id" class="adm-label">
      {{ label }}
      <span v-if="optional" class="adm-label__note">({{ t('adminShell.form.optional') }})</span>
    </label>
    <slot :id="id" :describedby="describedby" :invalid="Boolean(error)" />
    <div v-if="hint" :id="hintId" class="adm-hint">{{ hint }}</div>
    <div
      v-if="counter"
      :id="counterId"
      class="adm-counter"
      dir="ltr"
      :class="{ 'is-over': counter.count > counter.max }"
    >
      {{
        t('adminShell.form.counter', {
          count: fmt.number(counter.count),
          max: fmt.number(counter.max),
        })
      }}
    </div>
    <p v-if="error" :id="errorId" class="adm-error" role="alert">{{ error }}</p>
  </div>
</template>
