<script setup lang="ts">
import { computed } from 'vue';
import { PhotoImage } from '@amigurumi/ui';
import type { Category, MediaRef } from '@amigurumi/contracts';
import { coverProps } from './patternMedia.ts';
import { useLocale } from './useLocale.ts';

/** Category card for the Explore grid: photograph, name and pattern count on a dark scrim. */
const props = defineProps<{ category: Category; cover: MediaRef | null }>();
/** The cover picture could not be loaded; the parent may offer another one. */
const emit = defineEmits<{ coverFailed: [mediaId: string] }>();
const { t, n, locale } = useLocale();

const name = computed(() => props.category.name[locale.value]);
const image = computed(() => coverProps(props.cover, locale.value, name.value));
</script>

<template>
  <router-link
    :to="`/category/${category.id}`"
    class="mb-tile"
    :aria-label="
      t('explore.categoryTile', { name, n: n(category.patternCount) }, category.patternCount)
    "
  >
    <PhotoImage
      :src="image.src"
      :srcset="image.srcset"
      sizes="50vw"
      alt=""
      ratio="auto"
      position="50% 40%"
      @fail="cover && emit('coverFailed', cover.id)"
    />
    <span class="mb-tile__scrim" aria-hidden="true" />
    <span class="mb-tile__name" aria-hidden="true">{{ name }}</span>
    <span class="mb-tile__count" aria-hidden="true">{{ n(category.patternCount) }}</span>
  </router-link>
</template>

<style>
.mb-tile {
  position: relative;
  display: block;
  block-size: 92px;
  overflow: hidden;
  border-radius: 14px;
  background: var(--ag-sunk);
}
.mb-tile .ag-photo {
  position: absolute;
  inset: 0;
  block-size: 100%;
}
.mb-tile__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, var(--ag-photo-scrim), transparent 62%);
}
.mb-tile__name {
  position: absolute;
  inset-inline: 10px;
  inset-block-end: 8px;
  color: var(--ag-photo-label);
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.3;
}
.mb-tile__count {
  position: absolute;
  inset-inline-end: 10px;
  inset-block-end: 9px;
  color: var(--ag-photo-label);
  font-size: 11px;
  opacity: 0.9;
}
</style>
