<script setup lang="ts">
import { CloudOff, TriangleAlert } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { SyncStatus } from '../lib/noteSync.ts';

/**
 * "Not saved yet" with a retry button, shown while a change has not reached the server. `conflict` asks for a choice
 * instead (the screen opens the conflict dialog). Nothing is shown for notes that are saved or being saved.
 */
defineProps<{ status: SyncStatus }>();
const emit = defineEmits<{ retry: []; resolve: [] }>();
const { t } = useI18n();
</script>

<template>
  <div v-if="status === 'unsaved'" class="nb-sync" role="status" data-testid="sync-unsaved">
    <CloudOff :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <span class="nb-sync__text">{{ t('notebook.sync.unsaved') }}</span>
    <button type="button" class="nb-sync__action" data-testid="sync-retry" @click="emit('retry')">
      {{ t('notebook.sync.retry') }}
    </button>
  </div>
  <div
    v-else-if="status === 'conflict'"
    class="nb-sync is-conflict"
    role="status"
    data-testid="sync-conflict"
  >
    <TriangleAlert :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <span class="nb-sync__text">{{ t('notebook.conflict.title') }}</span>
    <button
      type="button"
      class="nb-sync__action"
      data-testid="sync-resolve"
      @click="emit('resolve')"
    >
      {{ t('notebook.conflict.review') }}
    </button>
  </div>
</template>

<style scoped>
.nb-sync {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-inline: 12px 4px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-warning) 16%, var(--ag-surf));
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  font-weight: 600;
}
.nb-sync.is-conflict {
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
}
.nb-sync__text {
  flex: 1;
  min-inline-size: 0;
}
.nb-sync__action {
  min-block-size: var(--ag-target);
  padding-inline: 12px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}
</style>
