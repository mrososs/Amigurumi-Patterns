<script setup lang="ts">
import { computed } from 'vue';
import type { AdPlacement, PatternSummary } from '@amigurumi/contracts';
import AdSlot from './AdSlot.vue';
import PatternCard from './PatternCard.vue';
import { interleaveAds } from './interleave.ts';

/** Two-column grid of pattern cards with an advertisement slot after every `everyNth` card. */
const props = defineProps<{
  patterns: readonly PatternSummary[];
  categoryName: (categoryId: string) => string;
  isSaved: (patternId: string) => boolean;
  ad?: AdPlacement | undefined;
}>();
defineEmits<{ toggleSave: [patternId: string] }>();

const entries = computed(() => interleaveAds(props.patterns, props.ad?.everyNth, (p) => p.id));
</script>

<template>
  <div class="mb-grid">
    <template v-for="entry in entries" :key="entry.key">
      <PatternCard
        v-if="entry.kind === 'item'"
        :pattern="entry.item"
        :category-name="categoryName(entry.item.categoryId)"
        :saved="isSaved(entry.item.id)"
        @toggle-save="$emit('toggleSave', $event)"
      />
      <div v-else-if="ad" class="mb-grid__ad"><AdSlot :placement="ad" /></div>
    </template>
  </div>
</template>

<style>
.mb-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 12px;
  margin-inline: var(--ag-page-margin);
}
.mb-grid__ad {
  grid-column: 1 / -1;
}
</style>
