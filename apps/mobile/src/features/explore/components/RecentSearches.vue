<script setup lang="ts">
import { ArrowUpRight, Clock } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** The reader's last searches (device only): tap to search again, arrow to edit in the field. */
defineProps<{ items: readonly string[] }>();
const emit = defineEmits<{ search: [word: string]; fill: [word: string]; clear: [] }>();
const { t } = useLocale();
</script>

<template>
  <section v-if="items.length > 0" class="mb-recent" data-testid="recent-searches">
    <div class="mb-recent__head">
      <h2 class="mb-recent__title">{{ t('explore.search.recent') }}</h2>
      <button type="button" class="mb-recent__clear" @click="emit('clear')">
        {{ t('explore.search.clearRecent') }}
      </button>
    </div>
    <ul class="mb-recent__list">
      <li v-for="word in items" :key="word" class="mb-recent__item">
        <button
          type="button"
          class="mb-recent__word"
          :aria-label="t('explore.search.useRecent', { q: word })"
          @click="emit('search', word)"
        >
          <Clock :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
          <span>{{ word }}</span>
        </button>
        <button
          type="button"
          class="mb-recent__fill"
          :aria-label="word"
          @click="emit('fill', word)"
        >
          <ArrowUpRight class="mb-flip" :size="17" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style>
.mb-recent {
  margin: 18px var(--ag-page-margin) 0;
}
.mb-recent__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.mb-recent__title {
  margin: 0;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.mb-recent__clear {
  min-block-size: 36px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.mb-recent__list {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.mb-recent__item {
  display: flex;
  align-items: center;
  border-block-end: 1px solid var(--ag-line);
}
.mb-recent__word {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-block-size: var(--ag-target);
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  font-size: 15px;
  text-align: start;
  cursor: pointer;
}
.mb-recent__word svg,
.mb-recent__fill {
  color: var(--ag-mut);
}
.mb-recent__fill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--ag-target);
  block-size: var(--ag-target);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
</style>
