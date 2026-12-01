<script setup lang="ts">
import { computed } from 'vue';
import { PhotoImage } from '@amigurumi/ui';
import type { Category, MediaRef } from '@amigurumi/contracts';
import { coverProps } from './patternMedia.ts';
import { useLocale } from './useLocale.ts';

/** Round 56px category shortcut for the home screen. */
const props = defineProps<{ category: Category; cover: MediaRef | null }>();
/** The cover picture could not be loaded; the parent may offer another one. */
const emit = defineEmits<{ coverFailed: [mediaId: string] }>();
const { locale } = useLocale();

const name = computed(() => props.category.name[locale.value]);
const image = computed(() => coverProps(props.cover, locale.value, name.value));
</script>

<template>
  <router-link :to="`/category/${category.id}`" class="mb-bubble">
    <span class="mb-bubble__image">
      <PhotoImage
        :src="image.src"
        :srcset="image.srcset"
        sizes="56px"
        alt=""
        ratio="1 / 1"
        @fail="cover && emit('coverFailed', cover.id)"
      />
    </span>
    <span class="mb-bubble__name">{{ name }}</span>
  </router-link>
</template>

<style>
.mb-bubble {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  inline-size: 64px;
  flex: none;
  color: var(--ag-ink2);
  text-decoration: none;
}
.mb-bubble__image {
  display: block;
  inline-size: 56px;
  block-size: 56px;
  overflow: hidden;
  border: 2px solid var(--ag-surf);
  border-radius: 28px;
  outline: 1px solid var(--ag-line2);
  background: var(--ag-sunk);
}
.mb-bubble__name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
}
</style>
