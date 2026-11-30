<script setup lang="ts">
import { IonInput } from '@ionic/vue';
import { Search, X } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { useLocale } from './useLocale.ts';

/** Pill search field (48px). Submitting (Enter or the keyboard's search key) emits `submit`. */
const model = defineModel<string>({ required: true });
defineProps<{ placeholder?: string; label?: string; focused?: boolean }>();
const emit = defineEmits<{ submit: []; clear: [] }>();
const { t } = useLocale();

function clear(): void {
  model.value = '';
  emit('clear');
}
</script>

<template>
  <form
    class="mb-search"
    :class="{ 'is-focused': focused }"
    role="search"
    @submit.prevent="emit('submit')"
  >
    <Search class="mb-search__icon" :size="19" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <ion-input
      v-model="model"
      class="mb-search__input"
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      :aria-label="label ?? t('explore.search.label')"
      :placeholder="placeholder ?? t('explore.search.placeholder')"
    />
    <button
      v-if="model"
      type="button"
      class="mb-search__clear"
      :aria-label="t('explore.search.clear')"
      @click="clear"
    >
      <X :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </button>
  </form>
</template>

<style>
.mb-search {
  display: flex;
  align-items: center;
  gap: 10px;
  block-size: var(--ag-target);
  padding-inline: 14px;
  border: 1.5px solid var(--ag-line2);
  border-radius: 24px;
  background: var(--ag-surf);
  font-size: 15px;
}
.mb-search:focus-within,
.mb-search.is-focused {
  border-color: var(--ag-pri);
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.mb-search__icon {
  flex: none;
  color: var(--ag-pri-d);
}
.mb-search__input {
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
  --color: var(--ag-ink);
  --placeholder-color: var(--ag-mut);
  --placeholder-opacity: 1;
  flex: 1;
  min-inline-size: 0;
  min-block-size: 40px;
  font-size: 15px;
}
.mb-search__input :focus-visible {
  outline: none;
}
.mb-search__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 36px;
  block-size: 36px;
  margin-inline-end: -8px;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: transparent;
  color: var(--ag-mut);
  cursor: pointer;
  flex: none;
}
</style>
