<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import type { PatternRow } from '../types.ts';

defineProps<{
  /** The pattern about to be deleted, or null when the dialog is closed. */
  target: PatternRow | null;
  busy: boolean;
  error: string | null;
}>();
defineEmits<{ confirm: []; cancel: []; unpublish: [] }>();

const { t } = useI18n();
</script>

<template>
  <ConfirmDialog
    :open="target !== null"
    :title="t('adminPatterns.delete.title')"
    :confirm-label="t('adminPatterns.delete.confirm')"
    tone="danger"
    :busy="busy"
    :error="error"
    @confirm="$emit('confirm')"
    @cancel="$emit('cancel')"
  >
    <template v-if="target">{{ t('adminPatterns.delete.body', { title: target.title }) }}</template>
    <template #tip>{{ t('adminPatterns.delete.tip') }}</template>
    <template #actions>
      <AgButton
        v-if="target && (target.status === 'published' || target.status === 'scheduled')"
        variant="ghost"
        class="adm-btn adm-btn--soft"
        :disabled="busy"
        @click="$emit('unpublish')"
      >
        {{ t('adminPatterns.delete.unpublishInstead') }}
      </AgButton>
    </template>
  </ConfirmDialog>
</template>
