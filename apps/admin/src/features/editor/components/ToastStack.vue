<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { X } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import type { Toast } from '../composables/useToasts.ts';

defineProps<{ toasts: readonly Toast[] }>();
defineEmits<{ dismiss: [id: number] }>();
const { t } = useI18n();
</script>

<template>
  <div class="ed-toasts" role="status" aria-live="polite">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="ed-toast"
      :class="`ed-toast--${toast.tone}`"
    >
      <span>{{ t(toast.messageKey) }}</span>
      <button
        class="ed-icon-btn"
        type="button"
        :aria-label="t('actions.close')"
        @click="$emit('dismiss', toast.id)"
      >
        <X :size="14" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
