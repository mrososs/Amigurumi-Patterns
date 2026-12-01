<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Clock } from '@lucide/vue';
import type { PatternDetail } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgBadge, PhotoImage } from '@amigurumi/ui';
import { imageSource } from '../lib/media.ts';
import { useLocaleFormat } from '../composables/useLocaleFormat.ts';

/** Cover photograph, category, reading time, title, designer and the summary that opens the article. */
const props = defineProps<{ pattern: PatternDetail }>();
const { t } = useI18n();
const fmt = useLocaleFormat();

const cover = computed(() =>
  imageSource(props.pattern.cover, props.pattern.locale, props.pattern.title),
);
const categoryName = computed(() => props.pattern.category.name[props.pattern.locale]);
const published = computed(() =>
  props.pattern.publishedAt
    ? t('reader.meta.published', { date: fmt.date(props.pattern.publishedAt) })
    : null,
);
</script>

<template>
  <header class="ag-hero">
    <div class="ag-hero__cover">
      <PhotoImage
        v-if="cover"
        :src="cover.src"
        :srcset="cover.srcset"
        sizes="(min-width: 700px) 640px, 100vw"
        :alt="cover.alt"
        ratio="1 / 1"
        position="50% 55%"
        eager
      />
    </div>
    <div class="ag-hero__text">
      <div class="ag-hero__chips">
        <AgBadge tone="primary">{{ categoryName }}</AgBadge>
        <span class="ag-hero__meta" :dir="fmt.dir.value">
          <Clock :size="iconSizes.inline - 2" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('reader.meta.minRead', { n: fmt.number(pattern.readingMinutes) }) }}
        </span>
        <span class="ag-hero__meta" aria-hidden="true">·</span>
        <span class="ag-hero__meta" :dir="fmt.dir.value">{{
          t(`difficulty.${pattern.difficulty}`)
        }}</span>
      </div>
      <h1 class="ag-hero__title" :lang="pattern.locale" dir="auto">{{ pattern.title }}</h1>
      <div class="ag-hero__designer">
        <span class="ag-hero__avatar" aria-hidden="true">{{
          pattern.designer.name.slice(0, 1)
        }}</span>
        <div class="ag-hero__designer-text" :dir="fmt.dir.value">
          <strong>{{ pattern.designer.name }}</strong>
          <span v-if="published">{{ published }}</span>
          <span v-if="pattern.credits.length > 0"> · {{ t('reader.meta.designerCredit') }}</span>
        </div>
      </div>
      <p v-if="pattern.summary" class="ag-hero__summary" :lang="pattern.locale" dir="auto">
        {{ pattern.summary }}
      </p>
    </div>
  </header>
</template>

<style scoped>
.ag-hero__cover {
  background: var(--ag-sunk);
  max-block-size: 440px;
  overflow: hidden;
  border-radius: 0;
}
@media (min-width: 700px) {
  .ag-hero__cover {
    border-radius: 0 0 var(--ag-radius-xl) var(--ag-radius-xl);
  }
}
.ag-hero__text {
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-5) var(--ag-page-margin) 0;
}
.ag-hero__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ag-hero__meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--ag-mut);
}
.ag-hero__title {
  margin: 12px 0 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h1-size);
  font-weight: var(--ag-h1-weight);
  line-height: var(--ag-h1-lh);
  letter-spacing: var(--ag-h1-ls, 0);
  color: var(--ag-ink);
  overflow-wrap: anywhere;
}
.ag-hero__designer {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-block-start: 14px;
  padding-block: 10px;
  border-block: 1px solid var(--ag-line);
}
.ag-hero__avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  inline-size: 38px;
  block-size: 38px;
  border-radius: 50%;
  background: var(--ag-soft);
  color: var(--ag-pri-d);
  font-family: var(--ag-font-display);
  font-weight: 700;
}
.ag-hero__designer-text {
  flex: 1;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ag-ink2);
}
.ag-hero__designer-text strong {
  display: block;
  color: var(--ag-ink);
}
.ag-hero__summary {
  margin: 18px 0 0;
  color: var(--ag-ink);
  font-family: var(--ag-font-reading);
  font-size: calc(var(--ag-reading-size) * 1.02);
  line-height: var(--ag-reading-lh);
  overflow-wrap: anywhere;
}
</style>
