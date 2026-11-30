<script setup lang="ts">
import { computed } from 'vue';
import { ChevronRight } from '@lucide/vue';
import { PhotoImage, ProgressBar } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { PatternSummary, ReadingProgress } from '@amigurumi/contracts';
import { coverProps } from '../../../shared/components/patternMedia.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Resume card for the pattern the reader stopped in (only shown to signed-in readers). */
const props = defineProps<{ pattern: PatternSummary; progress: ReadingProgress }>();
const { t, locale } = useLocale();
const cover = computed(() => coverProps(props.pattern.cover, locale.value, props.pattern.title));
</script>

<template>
  <router-link :to="`/pattern/${pattern.id}`" class="mb-resume" data-testid="continue-reading">
    <span class="mb-resume__thumb">
      <PhotoImage :src="cover.src" :alt="cover.alt" ratio="1 / 1" position="50% 60%" />
    </span>
    <span class="mb-resume__body">
      <span class="mb-resume__label">{{ t('home.continue') }}</span>
      <span class="mb-resume__title" :lang="pattern.locale">{{ pattern.title }}</span>
      <ProgressBar :value="progress.scrollRatio" :label="t('home.progressLabel')" />
    </span>
    <ChevronRight
      class="mb-flip mb-resume__chevron"
      :size="iconSizes.nav"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
  </router-link>
</template>

<style>
.mb-resume {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px var(--ag-page-margin) 0;
  padding: 10px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  color: inherit;
  text-decoration: none;
}
.mb-resume__thumb {
  display: block;
  inline-size: 52px;
  block-size: 52px;
  overflow: hidden;
  border-radius: var(--ag-radius-md);
  flex: none;
}
.mb-resume__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-inline-size: 0;
  gap: 2px;
}
.mb-resume__label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ag-pri-d);
}
.mb-resume__title {
  margin-block-end: 4px;
  overflow: hidden;
  font-size: 14px;
  font-weight: 700;
  color: var(--ag-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mb-resume .ag-progress {
  block-size: 4px;
  border-radius: 4px;
}
.mb-resume__chevron {
  flex: none;
  color: var(--ag-mut);
}
</style>
