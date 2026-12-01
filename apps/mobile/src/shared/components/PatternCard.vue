<script setup lang="ts">
import { computed } from 'vue';
import { Bookmark, BookmarkCheck } from '@lucide/vue';
import { PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import type { PatternSummary } from '@amigurumi/contracts';
import { coverProps } from './patternMedia.ts';
import { useLocale } from './useLocale.ts';

/** A pattern in a grid or horizontal rail: 4:5 photograph, title (2 lines), category and reading time. */
const props = withDefaults(
  defineProps<{
    pattern: PatternSummary;
    categoryName?: string;
    saved?: boolean;
    variant?: 'grid' | 'rail';
  }>(),
  { categoryName: '', saved: false, variant: 'grid' },
);
const emit = defineEmits<{ toggleSave: [patternId: string] }>();

const { t, n, locale } = useLocale();
const cover = computed(() => coverProps(props.pattern.cover, locale.value, props.pattern.title));
const titleDir = computed(() => (props.pattern.locale === 'ar' ? 'rtl' : 'ltr'));
</script>

<template>
  <article class="mb-card" :class="`mb-card--${variant}`" data-testid="pattern-card">
    <router-link :to="`/pattern/${pattern.id}`" class="mb-card__link">
      <div class="mb-card__media">
        <PhotoImage
          :src="cover.src"
          :srcset="cover.srcset"
          sizes="(min-width: 600px) 240px, 50vw"
          :alt="cover.alt"
          :missing-label="t('home.shared.coverMissing')"
          ratio="4 / 5"
          position="50% 45%"
        />
      </div>
      <h3 class="mb-card__title" :lang="pattern.locale" :dir="titleDir">{{ pattern.title }}</h3>
      <p class="mb-card__meta">
        <span v-if="categoryName">{{ categoryName }}</span>
        <span v-if="categoryName" aria-hidden="true">·</span>
        <span>{{ t('home.shared.minRead', { n: n(pattern.readingMinutes) }) }}</span>
      </p>
    </router-link>
    <button
      type="button"
      class="mb-card__save"
      :class="{ 'is-saved': saved }"
      :aria-pressed="saved"
      :aria-label="saved ? t('home.shared.saved') : t('home.shared.save')"
      @click="emit('toggleSave', pattern.id)"
    >
      <component
        :is="saved ? BookmarkCheck : Bookmark"
        :size="17"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
    </button>
  </article>
</template>

<style>
.mb-card {
  position: relative;
  display: block;
  min-inline-size: 0;
}
.mb-card--rail {
  inline-size: 148px;
  flex: none;
}
.mb-card__link {
  display: block;
  color: inherit;
  text-decoration: none;
}
.mb-card__media {
  border-radius: 14px;
  overflow: hidden;
  background: var(--ag-sunk);
}
.mb-card__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 8px 0 0;
  font-size: 14px;
  font-weight: 700;
  line-height: var(--ag-title-lh);
  padding-block: 0.1em;
  color: var(--ag-ink);
  text-align: start;
}
.mb-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.mb-card__save {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 32px;
  block-size: 32px;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: color-mix(in srgb, var(--ag-surf) 92%, transparent);
  color: var(--ag-ink2);
  cursor: pointer;
}
/* 48px touch target around the 32px visual button */
.mb-card__save::after {
  content: '';
  position: absolute;
  inset: -8px;
}
.mb-card__save.is-saved {
  color: var(--ag-pri-d);
}
</style>
