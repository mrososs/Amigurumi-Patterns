<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { LocaleCode, ReadingSettings } from '@amigurumi/design-tokens';
import type { PreferencesSyncState } from '../composables/useReadingPreferencesSync.ts';
import AppearancePanel from './AppearancePanel.vue';
import BottomSheet from './BottomSheet.vue';

/** Reading appearance sheet (design 23). Changes apply instantly; when signed in they sync to the account. */
const props = defineProps<{
  open: boolean;
  settings: ReadingSettings;
  patternLocale: LocaleCode;
  uiLocale: LocaleCode;
  signedIn: boolean;
  sync: PreferencesSyncState;
}>();
const emit = defineEmits<{ change: [patch: Partial<ReadingSettings>]; close: []; retry: [] }>();
const { t } = useI18n();

const status = computed(() => {
  if (!props.signedIn || props.sync === 'local') return t('reader.appearance.local');
  if (props.sync === 'failed') return t('reader.appearance.syncFailed');
  return props.sync === 'synced' ? t('reader.appearance.synced') : null;
});
</script>

<template>
  <BottomSheet
    :open="open"
    :title="t('reader.appearance.title')"
    :initial="0.8"
    @close="emit('close')"
  >
    <AppearancePanel
      :settings="settings"
      :pattern-locale="patternLocale"
      :ui-locale="uiLocale"
      @change="emit('change', $event)"
    />
    <p
      v-if="status"
      class="ag-appear-status"
      :class="{ 'is-error': sync === 'failed' }"
      role="status"
    >
      {{ status }}
      <button v-if="sync === 'failed'" type="button" class="ag-appear-retry" @click="emit('retry')">
        {{ t('reader.appearance.retry') }}
      </button>
    </p>
  </BottomSheet>
</template>

<style scoped>
.ag-appear-status {
  margin: var(--ag-space-4) 0 0;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  color: var(--ag-mut);
}
.ag-appear-retry {
  min-block-size: 44px;
  margin-inline-start: 8px;
  padding-inline: 12px;
  border: 1px solid currentColor;
  border-radius: 22px;
  background: transparent;
  color: inherit;
  font-family: var(--ag-font-ui);
  font-size: 12.5px;
  font-weight: 800;
  cursor: pointer;
}
.ag-appear-status.is-error {
  color: var(--ag-error);
}
</style>
