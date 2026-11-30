<script setup lang="ts">
import { AgButton, AgSkeleton } from '@amigurumi/ui';
import type { AdPlacement, PatternSummary } from '@amigurumi/contracts';
import ErrorState from '../../../shared/components/ErrorState.vue';
import PatternGrid from '../../../shared/components/PatternGrid.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';

/**
 * Grid of patterns with every state a list needs: first-load skeleton, error with retry, an empty slot, the
 * advertisement every Nth card and a "show more" button that keeps already loaded patterns in place.
 */
defineProps<{
  patterns: readonly PatternSummary[];
  loading: boolean;
  loadingMore: boolean;
  error: unknown;
  hasMore: boolean;
  categoryName: (categoryId: string) => string;
  isSaved: (patternId: string) => boolean;
  ad?: AdPlacement | undefined;
}>();
defineEmits<{ retry: []; loadMore: []; toggleSave: [patternId: string] }>();
const { t } = useLocale();
</script>

<template>
  <div class="mb-list-state">
    <div
      v-if="loading"
      class="mb-grid"
      role="status"
      :aria-label="t('state.loading')"
      data-testid="list-skeleton"
    >
      <div v-for="i in 4" :key="i" class="mb-list-state__skel">
        <AgSkeleton height="0" radius="14px" class="mb-list-state__img" />
        <AgSkeleton width="85%" height="12px" />
        <AgSkeleton width="55%" height="10px" />
      </div>
    </div>
    <ErrorState v-else-if="error && patterns.length === 0" :error="error" @retry="$emit('retry')" />
    <slot v-else-if="patterns.length === 0" name="empty" />
    <template v-else>
      <PatternGrid
        :patterns="patterns"
        :category-name="categoryName"
        :is-saved="isSaved"
        :ad="ad"
        @toggle-save="$emit('toggleSave', $event)"
      />
      <ErrorState v-if="error" :error="error" @retry="$emit('retry')" />
      <div v-if="hasMore" class="mb-list-state__more">
        <AgButton
          variant="secondary"
          :loading="loadingMore"
          data-testid="load-more"
          @click="$emit('loadMore')"
        >
          {{ t('explore.loadMore') }}
        </AgButton>
      </div>
    </template>
  </div>
</template>

<style>
.mb-list-state__skel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mb-list-state__img {
  display: block;
  inline-size: 100%;
  aspect-ratio: 4 / 5;
  block-size: auto !important;
}
.mb-list-state__more {
  display: flex;
  justify-content: center;
  padding: var(--ag-space-5) var(--ag-page-margin) var(--ag-space-6);
}
</style>
