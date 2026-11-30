<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '../../../shared/components/useLocale.ts';
import type { PasswordStrength } from '../composables/passwordStrength.ts';

/** Four-segment strength meter with a text label (colour is never the only signal). */
const props = defineProps<{ strength: PasswordStrength }>();
const { t } = useLocale();
const label = computed(() =>
  props.strength.level === 'none' ? '' : t(`auth.strength.${props.strength.level}`),
);
</script>

<template>
  <div v-if="strength.score > 0" class="mb-strength" :data-level="strength.level">
    <div
      class="mb-strength__bars"
      role="meter"
      aria-valuemin="0"
      aria-valuemax="4"
      :aria-valuenow="strength.score"
      :aria-label="t('auth.strength.label')"
      :aria-valuetext="label"
    >
      <span
        v-for="i in 4"
        :key="i"
        class="mb-strength__bar"
        :class="{ 'is-on': i <= strength.score }"
      />
    </div>
    <p class="mb-strength__label">{{ label }}</p>
  </div>
</template>

<style>
.mb-strength {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-block-start: -6px;
}
.mb-strength__bars {
  display: flex;
  gap: 6px;
}
.mb-strength__bar {
  flex: 1;
  block-size: 5px;
  border-radius: 3px;
  background: var(--ag-line);
}
.mb-strength[data-level='weak'] .mb-strength__bar.is-on {
  background: var(--ag-error);
}
.mb-strength[data-level='fair'] .mb-strength__bar.is-on {
  background: var(--ag-warning);
}
.mb-strength[data-level='good'] .mb-strength__bar.is-on,
.mb-strength[data-level='strong'] .mb-strength__bar.is-on {
  background: var(--ag-success);
}
.mb-strength__label {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--ag-ink2);
}
</style>
