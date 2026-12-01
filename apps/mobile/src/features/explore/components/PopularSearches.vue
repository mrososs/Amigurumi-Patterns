<script setup lang="ts">
import { TrendingUp } from '@lucide/vue';
import { AgChip } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Most used tags as one-tap searches. */
defineProps<{ words: readonly string[] }>();
const emit = defineEmits<{ search: [word: string] }>();
const { t } = useLocale();
</script>

<template>
  <section v-if="words.length > 0" class="mb-popular" data-testid="popular-searches">
    <h2 class="mb-popular__title">{{ t('explore.search.popular') }}</h2>
    <div class="mb-popular__chips mb-chips">
      <AgChip v-for="word in words" :key="word" tone="soft" @click="emit('search', word)">
        <TrendingUp :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ word }}
      </AgChip>
    </div>
  </section>
</template>

<style>
.mb-popular {
  margin: 16px var(--ag-page-margin) 0;
}
.mb-popular__title {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.mb-popular__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-2);
}
</style>
