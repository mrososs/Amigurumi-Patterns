<script setup lang="ts">
import type { Component } from 'vue';
import { AgSkeleton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import SampleBadge from './SampleBadge.vue';

defineProps<{
  label: string;
  value: string;
  icon?: Component;
  /** Small line under the value, e.g. the period it covers. */
  note?: string;
  loading?: boolean;
  sample?: boolean;
}>();
</script>

<template>
  <section class="stat" :aria-label="label">
    <div class="stat__top">
      <h3 class="stat__label">{{ label }}</h3>
      <component
        :is="icon"
        v-if="icon"
        class="stat__icon"
        :size="iconSizes.inline + 2"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
    </div>
    <AgSkeleton v-if="loading" width="70%" height="30px" />
    <p v-else class="stat__value">{{ value }}</p>
    <div v-if="note || sample" class="stat__note">
      <span v-if="note">{{ note }}</span>
      <SampleBadge v-if="sample" />
    </div>
  </section>
</template>

<style scoped>
.stat {
  display: grid;
  gap: 10px;
  padding: 18px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  min-inline-size: 0;
}
.stat__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ag-space-2);
}
.stat__label {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.stat__icon {
  flex: none;
  color: var(--ag-mut);
}
.stat__value {
  margin: 0;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 30px;
  line-height: 1;
  letter-spacing: -0.5px;
  color: var(--ag-ink);
}
[dir='rtl'] .stat__value {
  letter-spacing: 0;
  line-height: 1.3;
}
.stat__note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ag-space-2);
  font-size: 12.5px;
  color: var(--ag-mut);
}
</style>
