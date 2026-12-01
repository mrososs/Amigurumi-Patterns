<script setup lang="ts">
import { computed } from 'vue';
import { PhotoImage, assets } from '@amigurumi/ui';
import type { PatternSummary } from '@amigurumi/contracts';
import AssetImage from '../../../shared/components/AssetImage.vue';
import { coverProps } from '../../../shared/components/patternMedia.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** "Pattern of the week": the first featured pattern on a soft pink card, with its cover photograph. */
const props = defineProps<{ pattern: PatternSummary; categoryName: string }>();
const { t, n, locale } = useLocale();
const cover = computed(() => coverProps(props.pattern.cover, locale.value, props.pattern.title));
</script>

<template>
  <router-link :to="`/pattern/${pattern.id}`" class="mb-hero" data-testid="weekly-hero">
    <span class="mb-hero__texture" aria-hidden="true">
      <AssetImage :asset="assets.photos.texture" ratio="auto" decorative texture />
    </span>
    <span class="mb-hero__text">
      <span class="mb-hero__eyebrow">{{ t('home.weekly.eyebrow') }}</span>
      <span class="mb-hero__title" :lang="pattern.locale">{{ pattern.title }}</span>
      <span class="mb-hero__meta">
        {{ t('home.shared.minRead', { n: n(pattern.readingMinutes) }) }}
        <template v-if="categoryName"> · {{ categoryName }}</template>
      </span>
      <span class="mb-hero__cta">{{ t('home.weekly.cta') }}</span>
    </span>
    <span class="mb-hero__photo">
      <PhotoImage
        :src="cover.src"
        :srcset="cover.srcset"
        sizes="160px"
        :alt="cover.alt"
        :missing-label="t('home.shared.coverMissing')"
        ratio="auto"
        position="50% 40%"
      />
    </span>
  </router-link>
</template>

<style>
.mb-hero {
  position: relative;
  display: block;
  block-size: 164px;
  margin: 14px var(--ag-page-margin) 0;
  overflow: hidden;
  border-radius: 22px;
  background: var(--ag-soft);
  color: inherit;
  text-decoration: none;
}
.mb-hero__texture {
  position: absolute;
  inset: 0;
  opacity: 0.32;
}
.mb-hero__texture .mb-asset,
.mb-hero__texture .ag-photo {
  block-size: 100%;
}
.mb-hero__text {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: 58%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 6px;
  padding: 16px 18px;
}
.mb-hero__eyebrow {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.6px;
  color: var(--ag-pri-d);
}
.mb-hero__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-family: var(--ag-font-display);
  font-size: 19px;
  font-weight: 600;
  /* locale line height (1.5 in Arabic) + padding so hamza and dots are not clipped by the line clamp */
  line-height: var(--ag-h2-lh);
  padding-block: 0.12em;
  /* never let the flex column squeeze the clamped box below its text height */
  flex: none;
  color: var(--ag-ink);
}
.mb-hero__meta {
  font-size: 12.5px;
  color: var(--ag-ink2);
}
.mb-hero__cta {
  display: inline-flex;
  align-items: center;
  block-size: 34px;
  margin-block-start: 6px;
  padding-inline: 14px;
  border-radius: 17px;
  background: var(--ag-pri);
  color: var(--ag-onpri);
  font-size: 13px;
  font-weight: 700;
}
.mb-hero__photo {
  position: absolute;
  inset-block: 10px;
  inset-inline-end: 10px;
  inline-size: 36%;
  overflow: hidden;
  border-radius: 16px;
  background: var(--ag-sunk);
}
.mb-hero__photo .ag-photo {
  block-size: 100%;
}
</style>
