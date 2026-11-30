<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Archive, CloudOff } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';

defineProps<{ busy?: boolean }>();
const emit = defineEmits<{ retry: []; restore: [] }>();
const { t } = useI18n();
const { draft, isEditor } = useEditorContext();

/** A failed save (network, 5xx, rejected by the server) while the edit is still unsaved. */
const saveFailed = computed(() => draft.saveState.value === 'error' && draft.dirty.value);
const saving = computed(() => draft.saveState.value === 'saving');

const reason = computed(() => t(`errors.${draft.saveError.value ?? 'unknown'}`));
</script>

<template>
  <div class="ed-banners">
    <div
      v-if="saveFailed"
      class="ed-banner ed-banner--error"
      role="alert"
      data-banner="save-failed"
    >
      <CloudOff :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <div class="ed-banner__text">
        <strong>{{ t('adminEditor.banner.saveFailed') }}</strong>
        <span>{{ reason }}</span>
        <span class="ed-hint">{{ t('adminEditor.banner.saveFailedHint') }}</span>
        <ul v-if="draft.saveDetails.value.length" class="ed-banner__details">
          <li v-for="(detail, index) in draft.saveDetails.value" :key="index" dir="auto">
            <code dir="ltr">{{ detail.path }}</code> {{ detail.message }}
          </li>
        </ul>
      </div>
      <AgButton size="sm" :loading="saving" @click="emit('retry')">
        {{ t('actions.retry') }}
      </AgButton>
    </div>

    <div
      v-if="draft.readOnly.value"
      class="ed-banner ed-banner--info"
      role="status"
      data-banner="archived"
    >
      <Archive :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <div class="ed-banner__text">
        <strong>{{ t('adminEditor.banner.archived') }}</strong>
        <span>{{ t('adminEditor.banner.archivedBody') }}</span>
      </div>
      <AgButton
        v-if="isEditor"
        size="sm"
        variant="secondary"
        :disabled="busy"
        @click="emit('restore')"
      >
        {{ t('adminEditor.header.restore') }}
      </AgButton>
    </div>
  </div>
</template>
