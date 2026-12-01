<script setup lang="ts">
import { computed } from 'vue';
import type { AdPlacement } from '@amigurumi/contracts';
import { useLocale } from './useLocale.ts';

/**
 * Advertisement placeholder. It reserves the placement's fixed height so the layout never jumps once a real
 * ad network (AdMob) is wired up, is always labelled as an advertisement, and says it is a prototype
 * placeholder: no real ad is requested or shown.
 */
const props = defineProps<{ placement: AdPlacement }>();
const { t } = useLocale();

const height = computed(() => `${props.placement.reservedHeight}px`);
const kind = computed(() =>
  props.placement.format === 'native' ? t('home.shared.ad.native') : t('home.shared.ad.banner'),
);
</script>

<template>
  <aside
    class="mb-ad"
    :style="{ blockSize: height, minBlockSize: height }"
    :aria-label="t('home.shared.ad.label')"
    :data-slot="placement.slot"
    :data-format="placement.format"
    data-testid="ad-slot"
  >
    <div class="mb-ad__thumb" aria-hidden="true" />
    <div class="mb-ad__body">
      <div class="mb-ad__head">
        <span class="mb-ad__tag">{{ t('home.shared.ad.label') }}</span>
        <span class="mb-ad__note">{{ kind }}</span>
      </div>
      <p class="mb-ad__proto">{{ t('home.shared.ad.prototype') }}</p>
      <div class="mb-ad__bar mb-ad__bar--long" aria-hidden="true" />
    </div>
  </aside>
</template>

<style>
.mb-ad {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  padding: 0 14px;
  overflow: hidden;
  border: 1px dashed var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-sunk);
}
.mb-ad__thumb {
  inline-size: 64px;
  block-size: 64px;
  max-block-size: 100%;
  flex: none;
  border-radius: 10px;
  background: var(--ag-line);
}
.mb-ad__body {
  flex: 1;
  min-inline-size: 0;
}
.mb-ad__head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mb-ad__tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--ag-ink2);
  color: var(--ag-bg);
  font-size: 10.5px;
  font-weight: 800;
  white-space: nowrap;
}
.mb-ad__note {
  overflow: hidden;
  font-size: 11.5px;
  color: var(--ag-mut);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mb-ad__proto {
  margin: 4px 0 0;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.mb-ad__bar {
  block-size: 8px;
  margin-block-start: 6px;
  border-radius: 4px;
  background: var(--ag-line);
}
.mb-ad__bar--long {
  inline-size: 70%;
}
</style>
