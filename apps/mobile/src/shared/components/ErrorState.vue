<script setup lang="ts">
import { computed } from 'vue';
import { TriangleAlert, WifiOff } from '@lucide/vue';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { errorMessageKey, isNetworkError } from './apiErrors.ts';
import { useLocale } from './useLocale.ts';

/** Failed request: translated message from `errors.<code>` and a retry action. */
const props = defineProps<{ error: unknown }>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useLocale();
const offline = computed(() => isNetworkError(props.error));
</script>

<template>
  <StatePanel
    :title="offline ? t('state.offline') : t('state.errorTitle')"
    :body="t(errorMessageKey(error))"
    :tone="offline ? 'info' : 'error'"
    data-testid="error-state"
  >
    <template #icon>
      <component
        :is="offline ? WifiOff : TriangleAlert"
        :size="iconSizes.large"
        :stroke-width="ICON_STROKE"
      />
    </template>
    <AgButton variant="secondary" @click="emit('retry')">{{ t('actions.retry') }}</AgButton>
  </StatePanel>
</template>
