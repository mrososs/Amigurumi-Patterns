<script setup lang="ts">
import { Bell } from '@lucide/vue';
import { assets } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import AssetImage from '../../../shared/components/AssetImage.vue';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Brand row: mascot, name and the notifications bell (with an unread dot). */
defineProps<{ unread: boolean }>();
const { t } = useLocale();
</script>

<template>
  <header class="mb-home-head">
    <div class="mb-home-head__mark">
      <AssetImage :asset="assets.brand.mascot" contain decorative />
    </div>
    <p class="mb-home-head__brand">{{ t('home.brand') }}</p>
    <router-link
      to="/notifications"
      class="mb-icon-btn mb-home-head__bell"
      :aria-label="
        unread ? `${t('home.notifications')}, ${t('home.unreadDot')}` : t('home.notifications')
      "
      data-testid="home-bell"
    >
      <Bell :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span v-if="unread" class="mb-home-head__dot" aria-hidden="true" />
    </router-link>
  </header>
</template>

<style>
.mb-home-head {
  display: flex;
  align-items: center;
  gap: 10px;
  block-size: 60px;
  padding-inline: 16px 12px;
}
.mb-home-head__mark {
  inline-size: 36px;
  flex: none;
}
.mb-home-head__brand {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 18px;
  font-weight: 700;
  color: var(--ag-ink);
}
.mb-home-head__bell {
  position: relative;
}
.mb-home-head__dot {
  position: absolute;
  inset-block-start: 11px;
  inset-inline-end: 12px;
  inline-size: 9px;
  block-size: 9px;
  border: 2px solid var(--ag-bg);
  border-radius: 50%;
  background: var(--ag-pri);
  box-sizing: content-box;
}
</style>
