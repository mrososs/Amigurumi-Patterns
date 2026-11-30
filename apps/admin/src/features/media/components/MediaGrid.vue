<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { MediaAsset } from '@amigurumi/contracts';
import { AgSkeleton, PhotoImage } from '@amigurumi/ui';
import { altFor, variantSrcset, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { licenceKey } from '../model.ts';
import LicenceBadge from './LicenceBadge.vue';

defineProps<{
  items: readonly MediaAsset[];
  loading: boolean;
  selectedId: string | null;
}>();
const emit = defineEmits<{ select: [id: string] }>();
const { t } = useI18n();
const fmt = useFormat();
</script>

<template>
  <ul v-if="loading" class="grid" aria-hidden="true">
    <li v-for="n in 12" :key="n"><AgSkeleton height="150px" radius="12px" /></li>
  </ul>
  <ul v-else class="grid">
    <li v-for="asset in items" :key="asset.id" class="grid__cell">
      <button
        type="button"
        class="tile"
        :class="{ 'is-selected': asset.id === selectedId }"
        :aria-pressed="asset.id === selectedId"
        :aria-label="`${asset.fileName}, ${t(`adminMedia.licence.${licenceKey(asset.license.status)}`)}`"
        @click="emit('select', asset.id)"
      >
        <PhotoImage
          :src="variantUrl(asset.variants, 480)"
          :srcset="variantSrcset(asset.variants)"
          sizes="180px"
          :alt="altFor(asset.altText, fmt.locale.value, asset.fileName)"
          ratio="1 / 1"
        />
        <span v-if="asset.license.status !== 'confirmed'" class="tile__badge">
          <LicenceBadge :status="asset.license.status" />
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tile {
  position: relative;
  display: block;
  inline-size: 100%;
  padding: 0;
  border: 0;
  border-radius: 12px;
  overflow: hidden;
  background: var(--ag-sunk);
  cursor: pointer;
}
.tile:hover {
  box-shadow: var(--ag-e2);
}
.tile.is-selected {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.tile__badge {
  position: absolute;
  inset-inline-start: 8px;
  inset-block-end: 8px;
}
</style>
