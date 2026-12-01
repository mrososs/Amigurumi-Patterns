<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import type { PatternRow } from '../types.ts';

defineProps<{
  archiveTarget: PatternRow | null;
  restoreTarget: PatternRow | null;
  busy: boolean;
  error: string | null;
}>();
defineEmits<{ confirm: []; cancel: [] }>();

const { t } = useI18n();
</script>

<template>
  <ConfirmDialog
    :open="archiveTarget !== null"
    :title="t('adminPatterns.archive.title')"
    :confirm-label="t('adminPatterns.archive.confirm')"
    :busy="busy"
    :error="error"
    @confirm="$emit('confirm')"
    @cancel="$emit('cancel')"
  >
    <template v-if="archiveTarget">
      {{ t('adminPatterns.archive.body', { title: archiveTarget.title }) }}
    </template>
  </ConfirmDialog>
  <ConfirmDialog
    :open="restoreTarget !== null"
    :title="t('adminPatterns.restore.title')"
    :confirm-label="t('adminPatterns.restore.confirm')"
    :busy="busy"
    :error="error"
    @confirm="$emit('confirm')"
    @cancel="$emit('cancel')"
  >
    <template v-if="restoreTarget">
      {{ t('adminPatterns.restore.body', { title: restoreTarget.title }) }}
    </template>
  </ConfirmDialog>
</template>
