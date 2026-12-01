<script setup lang="ts">
import { computed, useId } from 'vue';

const props = defineProps<{
  label: string;
  error?: string | null;
  hint?: string;
  /** Shown at the end of the label row, e.g. a character counter. */
  counter?: string;
  required?: boolean;
}>();

const id = useId();
const hintId = `${id}-hint`;
const errorId = `${id}-error`;
const describedby = computed(
  () =>
    [props.hint ? hintId : '', props.error ? errorId : ''].filter(Boolean).join(' ') || undefined,
);
</script>

<template>
  <div class="ed-field">
    <div class="ed-field__row">
      <label class="ed-field__label" :for="id">
        {{ label }}<span v-if="required" class="ed-field__req" aria-hidden="true"> *</span>
      </label>
      <span v-if="counter" class="ed-field__counter">{{ counter }}</span>
    </div>
    <slot :id="id" :described-by="describedby" :invalid="Boolean(error)" />
    <p v-if="hint" :id="hintId" class="ed-hint">{{ hint }}</p>
    <p v-if="error" :id="errorId" class="ed-error" role="alert">{{ error }}</p>
  </div>
</template>
