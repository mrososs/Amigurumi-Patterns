<script setup lang="ts">
import { AgSkeleton } from '@amigurumi/ui';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Placeholder while the feed loads: same blocks and sizes as the real screen, so nothing jumps. */
const { t } = useLocale();
</script>

<template>
  <div
    class="mb-home-skel"
    role="status"
    :aria-label="t('state.loading')"
    data-testid="home-skeleton"
  >
    <div class="mb-home-skel__hero"><AgSkeleton height="164px" radius="22px" /></div>
    <div class="mb-home-skel__bubbles">
      <span v-for="i in 5" :key="i" class="mb-home-skel__bubble">
        <AgSkeleton width="56px" height="56px" radius="28px" />
        <AgSkeleton width="40px" height="10px" />
      </span>
    </div>
    <div class="mb-home-skel__row">
      <span v-for="i in 3" :key="i" class="mb-home-skel__card">
        <AgSkeleton width="148px" height="185px" radius="14px" />
        <AgSkeleton width="120px" height="12px" />
        <AgSkeleton width="80px" height="10px" />
      </span>
    </div>
  </div>
</template>

<style>
.mb-home-skel__hero {
  margin: 14px var(--ag-page-margin) 0;
}
.mb-home-skel__bubbles,
.mb-home-skel__row {
  display: flex;
  gap: 12px;
  margin-block-start: 18px;
  padding-inline: var(--ag-page-margin);
  overflow: hidden;
}
.mb-home-skel__bubble,
.mb-home-skel__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  flex: none;
}
.mb-home-skel__bubble {
  align-items: center;
  inline-size: 64px;
}
</style>
