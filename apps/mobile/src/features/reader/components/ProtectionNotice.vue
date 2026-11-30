<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { LockKeyhole } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useLocaleFormat } from '../composables/useLocaleFormat.ts';

/**
 * Honest protection notice for patterns flagged `protected`: copy and share are off (deterrent), and the screenshot
 * blocking is only claimed when the platform really provides it (Android `FLAG_SECURE`, a later native task).
 */
const props = defineProps<{ nativeActive: boolean }>();
const { t } = useI18n();
const fmt = useLocaleFormat();
const text = computed(() =>
  props.nativeActive ? t('reader.protection.native') : t('reader.protection.web'),
);
</script>

<template>
  <aside
    class="ag-protect"
    :dir="fmt.dir.value"
    role="note"
    :aria-label="t('reader.protection.title')"
  >
    <LockKeyhole :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <p>{{ text }}</p>
  </aside>
</template>

<style scoped>
.ag-protect {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-inline-size: var(--ag-reader-column);
  margin: var(--ag-space-4) auto 0;
  padding: 10px 14px;
  inline-size: calc(100% - var(--ag-page-margin) * 2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  line-height: 1.5;
}
.ag-protect svg {
  flex: none;
  margin-block-start: 1px;
}
.ag-protect p {
  margin: 0;
}
</style>
