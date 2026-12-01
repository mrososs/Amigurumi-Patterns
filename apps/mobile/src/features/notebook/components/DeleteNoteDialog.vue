<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import NotebookDialog from './NotebookDialog.vue';

/** "Delete this note?" The note and its reminder are removed for good, so the reader confirms first. */
defineProps<{ open: boolean; busy?: boolean }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();
</script>

<template>
  <NotebookDialog
    :open="open"
    :title="t('notebook.detail.deleteTitle')"
    :body="t('notebook.detail.deleteBody')"
    @close="emit('cancel')"
  >
    <template #actions>
      <AgButton
        variant="danger"
        :loading="busy"
        data-testid="delete-confirm"
        @click="emit('confirm')"
      >
        {{ t('notebook.detail.deleteConfirm') }}
      </AgButton>
      <AgButton variant="secondary" data-testid="delete-cancel" @click="emit('cancel')">
        {{ t('notebook.detail.cancel') }}
      </AgButton>
    </template>
  </NotebookDialog>
</template>
