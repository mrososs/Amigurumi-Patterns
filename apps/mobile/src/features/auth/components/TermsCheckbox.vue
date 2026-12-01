<script setup lang="ts">
import { useId } from 'vue';
import { Check } from '@lucide/vue';

/** Terms consent: a 22px box inside a 48px-tall tap area, with an inline error. */
const model = defineModel<boolean>({ required: true });
defineProps<{ label: string; error?: string }>();
const id = useId();
</script>

<template>
  <div class="mb-terms">
    <label class="mb-terms__row" :for="id">
      <input
        :id="id"
        v-model="model"
        type="checkbox"
        class="mb-terms__input"
        :aria-invalid="error ? 'true' : undefined"
      />
      <span class="mb-terms__box" aria-hidden="true">
        <Check v-if="model" :size="15" :stroke-width="3" />
      </span>
      <span class="mb-terms__label">{{ label }}</span>
    </label>
    <p v-if="error" class="mb-terms__error" role="alert">{{ error }}</p>
  </div>
</template>

<style>
.mb-terms__row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-block-size: var(--ag-target);
  cursor: pointer;
}
.mb-terms__input {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.mb-terms__box {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 22px;
  block-size: 22px;
  margin-block-start: 2px;
  flex: none;
  border: 1.5px solid var(--ag-line2);
  border-radius: 7px;
  background: var(--ag-surf);
  color: var(--ag-onpri);
}
.mb-terms__input:checked + .mb-terms__box {
  border-color: var(--ag-pri);
  background: var(--ag-pri);
}
.mb-terms__input:focus-visible + .mb-terms__box {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.mb-terms__label {
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--ag-ink2);
}
.mb-terms__error {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--ag-error);
}
</style>
