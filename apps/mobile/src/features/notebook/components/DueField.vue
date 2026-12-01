<script setup lang="ts">
import { useId } from 'vue';
import { X } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import '../notebook.css';

/** Optional due date: a native date input (ISO `YYYY-MM-DD`, same in Arabic and English) and a clear button. */
const model = defineModel<string | null>({ required: true });
const { t } = useI18n();
const id = useId();

function onInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  model.value = value === '' ? null : value;
}
</script>

<template>
  <div class="nb-due-field">
    <label class="nb-label" :for="id">{{ t('notebook.editor.dueLabel') }}</label>
    <div class="nb-due-field__row">
      <input
        :id="id"
        class="nb-native"
        type="date"
        :value="model ?? ''"
        data-testid="due-input"
        @input="onInput"
      />
      <button
        v-if="model"
        type="button"
        class="nb-due-field__clear"
        :aria-label="t('notebook.editor.dueClear')"
        data-testid="due-clear"
        @click="model = null"
      >
        <X :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.nb-due-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nb-due-field__row {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
}
.nb-due-field__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  inline-size: var(--ag-target);
  block-size: var(--ag-target);
  padding: 0;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-mut);
  cursor: pointer;
}
</style>
