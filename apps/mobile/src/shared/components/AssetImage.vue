<script setup lang="ts">
import { PhotoImage, type AssetEntry } from '@amigurumi/ui';
import { useLocale } from './useLocale.ts';

/** A register photograph or brand file (`assets` in @amigurumi/ui) rendered through PhotoImage. */
withDefaults(
  defineProps<{
    asset: AssetEntry;
    ratio?: string;
    /** Transparent cut-outs and logos: show the whole picture instead of cropping it. */
    contain?: boolean;
    /** Purely decorative images get an empty alternative text. */
    decorative?: boolean;
  }>(),
  { ratio: '1 / 1', contain: false, decorative: false },
);

const { locale } = useLocale();
</script>

<template>
  <div class="mb-asset" :class="{ 'mb-asset--contain': contain }">
    <PhotoImage
      :src="asset.src"
      :alt="decorative ? '' : asset.alt[locale]"
      :ratio="ratio"
      :position="asset.focus"
    />
  </div>
</template>

<style>
.mb-asset {
  inline-size: 100%;
  border-radius: inherit;
}
.mb-asset--contain .ag-photo {
  background: transparent;
}
.mb-asset--contain .ag-photo__img {
  object-fit: contain;
}
</style>
