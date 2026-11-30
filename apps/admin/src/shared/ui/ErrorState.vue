<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { TriangleAlert } from '@lucide/vue';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { isApiClientError } from '@amigurumi/api-client';

const props = defineProps<{
  error: unknown;
  /** Heading; defaults to the generic "Something went wrong". */
  title?: string;
}>();
defineEmits<{ retry: [] }>();

const { t } = useI18n();
const body = computed(() =>
  isApiClientError(props.error) ? t(props.error.messageKey) : t('state.errorBody'),
);
</script>

<template>
  <StatePanel :title="title ?? t('state.errorTitle')" :body="body">
    <template #icon>
      <TriangleAlert :size="iconSizes.large" :stroke-width="ICON_STROKE" />
    </template>
    <AgButton variant="secondary" class="adm-btn" @click="$emit('retry')">
      {{ t('actions.retry') }}
    </AgButton>
  </StatePanel>
</template>
