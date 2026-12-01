<script setup lang="ts">
import type { PatternSummary } from '@amigurumi/contracts';
import PatternCard from '../../../shared/components/PatternCard.vue';
import SectionHeader from '../../../shared/components/SectionHeader.vue';

/** A titled, horizontally scrolling row of pattern cards. */
defineProps<{
  title: string;
  patterns: readonly PatternSummary[];
  categoryName: (categoryId: string) => string;
  isSaved: (patternId: string) => boolean;
  actionLabel?: string;
  actionTo?: string;
}>();
defineEmits<{ toggleSave: [patternId: string] }>();
</script>

<template>
  <section v-if="patterns.length > 0" class="mb-rail-section">
    <SectionHeader :title="title" :action-label="actionLabel ?? ''" :to="actionTo ?? ''" />
    <div class="mb-rail" role="list">
      <div v-for="pattern in patterns" :key="pattern.id" role="listitem">
        <PatternCard
          :pattern="pattern"
          variant="rail"
          :category-name="categoryName(pattern.categoryId)"
          :saved="isSaved(pattern.id)"
          @toggle-save="$emit('toggleSave', $event)"
        />
      </div>
    </div>
  </section>
</template>

<style>
.mb-rail-section {
  margin-block-start: 20px;
}
.mb-rail {
  display: flex;
  gap: 12px;
  margin-block-start: 12px;
  padding-inline: var(--ag-page-margin);
  padding-block-end: 4px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scroll-padding-inline: var(--ag-page-margin);
  scrollbar-width: none;
}
.mb-rail::-webkit-scrollbar {
  display: none;
}
.mb-rail > * {
  scroll-snap-align: start;
  flex: none;
}
</style>
