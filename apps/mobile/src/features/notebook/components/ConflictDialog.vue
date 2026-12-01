<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import NotebookDialog from './NotebookDialog.vue';

/** `409 revision_conflict`: the note changed elsewhere. The reader must choose; the dialog cannot be dismissed. */
defineProps<{ open: boolean; busy?: boolean }>();
const emit = defineEmits<{ mine: []; theirs: [] }>();
const { t } = useI18n();
</script>

<template>
  <NotebookDialog
    :open="open"
    :title="t('notebook.conflict.title')"
    :body="t('notebook.conflict.body')"
    :dismissable="false"
  >
    <template #actions>
      <AgButton :loading="busy" data-testid="conflict-mine" @click="emit('mine')">
        {{ t('notebook.conflict.mine') }}
      </AgButton>
      <AgButton
        variant="secondary"
        :disabled="busy"
        data-testid="conflict-theirs"
        @click="emit('theirs')"
      >
        {{ t('notebook.conflict.theirs') }}
      </AgButton>
    </template>
  </NotebookDialog>
</template>
