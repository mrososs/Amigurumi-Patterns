<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';

/**
 * Stands in for protected content until native screenshot protection is CONFIRMED (fail closed): a skeleton while the
 * native flag is being set, and a clear error with Retry when it could not be set. The real content is never rendered
 * in either state.
 */
defineProps<{ blocked: boolean }>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useI18n();
</script>

<template>
  <StatePanel
    v-if="blocked"
    tone="error"
    :title="t('reader.protection.failedTitle')"
    :body="t('reader.protection.failedBody')"
  >
    <AgButton @click="emit('retry')">{{ t('actions.retry') }}</AgButton>
  </StatePanel>
  <div v-else class="ag-protpend" role="status" :aria-label="t('reader.protection.checking')">
    <AgSkeleton width="100%" height="22px" />
    <AgSkeleton width="100%" height="18px" />
    <AgSkeleton width="82%" height="18px" />
    <AgSkeleton width="100%" height="18px" />
  </div>
</template>

<style scoped>
.ag-protpend {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-inline-size: var(--ag-reader-column);
  margin-inline: auto;
  padding: var(--ag-space-5) var(--ag-page-margin);
}
</style>
