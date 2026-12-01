<script setup lang="ts">
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Saved / completed / notes counts. A count that has not loaded yet shows an en dash. */
defineProps<{
  saved?: number | undefined;
  completed?: number | undefined;
  notes?: number | undefined;
}>();
const { t, n } = useLocale();

function show(value: number | undefined): string {
  return value === undefined ? '–' : n(value);
}
</script>

<template>
  <dl class="mb-stats" data-testid="profile-stats">
    <div class="mb-stats__item">
      <dt class="mb-stats__label">{{ t('profile.stats.saved') }}</dt>
      <dd class="mb-stats__value">{{ show(saved) }}</dd>
    </div>
    <div class="mb-stats__item">
      <dt class="mb-stats__label">{{ t('profile.stats.completed') }}</dt>
      <dd class="mb-stats__value">{{ show(completed) }}</dd>
    </div>
    <div class="mb-stats__item">
      <dt class="mb-stats__label">{{ t('profile.stats.notes') }}</dt>
      <dd class="mb-stats__value">{{ show(notes) }}</dd>
    </div>
  </dl>
</template>

<style>
.mb-stats {
  display: flex;
  margin: 6px var(--ag-page-margin) 16px;
  padding: 14px 0;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
}
.mb-stats__item {
  display: flex;
  flex: 1;
  flex-direction: column-reverse;
  align-items: center;
}
.mb-stats__value {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 22px;
  font-weight: 600;
  color: var(--ag-ink);
}
.mb-stats__label {
  font-size: 12px;
  color: var(--ag-mut);
}
</style>
