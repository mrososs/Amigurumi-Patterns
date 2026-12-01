<script setup lang="ts">
import { WifiOff } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useLocale } from './useLocale.ts';
import { useOnline } from './useOnline.ts';

/** Quiet hint shown while the device is offline. */
const online = useOnline();
const { t } = useLocale();
</script>

<template>
  <div v-if="!online" class="mb-offline" role="status" data-testid="offline-banner">
    <WifiOff :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <span>{{ t('home.shared.offline') }}</span>
  </div>
</template>

<style>
.mb-offline {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  margin: var(--ag-space-2) var(--ag-page-margin) 0;
  padding: var(--ag-space-2) var(--ag-space-3);
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-info) 14%, var(--ag-surf));
  color: var(--ag-ink2);
  font-size: 13px;
}
</style>
