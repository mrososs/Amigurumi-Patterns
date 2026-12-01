<script setup lang="ts">
import { computed } from 'vue';
import { AgBadge } from '@amigurumi/ui';
import type { ApiMode } from '@amigurumi/contracts';
import { env } from '../../../app/env.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';

/**
 * Says plainly that the notebook is simulated. Shown ONLY in mock mode: with a local or staging API the notes are
 * stored by the real server and nothing here is simulated.
 */
const props = withDefaults(defineProps<{ mode?: ApiMode }>(), { mode: undefined });
const { t } = useLocale();
const simulated = computed(() => (props.mode ?? env.apiMode) === 'mock');
</script>

<template>
  <p v-if="simulated" class="nb-proto" role="note" data-testid="notebook-prototype">
    <AgBadge tone="apricot">{{ t('state.prototype') }}</AgBadge>
    <span>{{ t('notebook.prototype') }}</span>
  </p>
</template>

<style scoped>
.nb-proto {
  display: flex;
  align-items: flex-start;
  gap: var(--ag-space-2);
  margin: var(--ag-space-3) 0 0;
  padding: 10px 12px;
  border: 1px dashed var(--ag-line2);
  border-radius: var(--ag-radius-md);
  color: var(--ag-ink2);
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  line-height: 1.5;
}
</style>
