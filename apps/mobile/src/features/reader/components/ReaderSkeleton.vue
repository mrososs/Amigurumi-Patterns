<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgSkeleton } from '@amigurumi/ui';

/** Loading placeholder with the proportions of the real reader (cover, title, lines), so nothing jumps. */
const { t } = useI18n();
</script>

<template>
  <div class="ag-rsk" role="status" :aria-label="t('reader.states.loadingLabel')">
    <AgSkeleton width="100%" height="min(100vw, 440px)" radius="0" />
    <div class="ag-rsk__text">
      <AgSkeleton width="40%" height="22px" radius="11px" />
      <AgSkeleton width="92%" height="30px" />
      <AgSkeleton width="64%" height="30px" />
      <AgSkeleton width="100%" height="18px" />
      <AgSkeleton width="100%" height="18px" />
      <AgSkeleton width="78%" height="18px" />
    </div>
  </div>
</template>

<style scoped>
.ag-rsk__text {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-5) var(--ag-page-margin);
}
.ag-rsk :deep(.ag-skeleton) {
  display: block;
}
</style>
