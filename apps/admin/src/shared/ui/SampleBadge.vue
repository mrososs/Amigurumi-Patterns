<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <span class="sample-badge">{{ t('state.sampleData') }}</span>
</template>

<style scoped>
.sample-badge {
  display: inline-flex;
  align-items: center;
  block-size: 22px;
  padding-inline: 9px;
  border-radius: 11px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  background: color-mix(in srgb, var(--ag-warning) 18%, var(--ag-surf));
  color: var(--ag-apr-t);
}
</style>
