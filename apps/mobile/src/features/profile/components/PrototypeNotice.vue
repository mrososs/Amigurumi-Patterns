<script setup lang="ts">
import { AgBadge } from '@amigurumi/ui';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Says plainly which parts of this build are simulated, so nobody mistakes the prototype for production. */
const { t } = useLocale();
const KEYS = ['data', 'account', 'voice', 'ads', 'push', 'analytics'] as const;
</script>

<template>
  <section class="mb-proto" data-testid="prototype-section" aria-labelledby="mb-proto-title">
    <div class="mb-proto__head">
      <AgBadge tone="apricot">{{ t('state.prototype') }}</AgBadge>
      <h2 id="mb-proto-title" class="mb-proto__title">
        {{ t('profile.settings.prototype.title') }}
      </h2>
    </div>
    <p class="mb-proto__intro">{{ t('profile.settings.prototype.intro') }}</p>
    <ul class="mb-proto__list">
      <li v-for="key in KEYS" :key="key">{{ t(`profile.settings.prototype.${key}`) }}</li>
    </ul>
  </section>
</template>

<style>
.mb-proto {
  margin: 18px var(--ag-page-margin) 0;
  padding: 14px 16px;
  border: 1px dashed var(--ag-line2);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-sunk);
}
.mb-proto__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mb-proto__title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--ag-ink);
}
.mb-proto__intro {
  margin: 10px 0 6px;
  font-size: 13px;
  color: var(--ag-ink2);
}
.mb-proto__list {
  margin: 0;
  padding-inline-start: 18px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ag-ink2);
}
</style>
