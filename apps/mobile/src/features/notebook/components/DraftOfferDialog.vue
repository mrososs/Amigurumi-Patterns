<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatRelative, type LocaleCode } from '@amigurumi/localization';
import { AgButton } from '@amigurumi/ui';
import NotebookDialog from './NotebookDialog.vue';

/** Offered when the editor opens and an unsaved draft of this reader exists. The reader decides; nothing is applied silently. */
const props = defineProps<{ open: boolean; savedAt: number; locale: LocaleCode }>();
const emit = defineEmits<{ restore: []; discard: [] }>();
const { t } = useI18n();
const when = computed(() => formatRelative(props.savedAt, props.locale));
</script>

<template>
  <NotebookDialog
    :open="open"
    :title="t('notebook.editor.draft.title')"
    :body="t('notebook.editor.draft.body', { when })"
    :dismissable="false"
  >
    <template #actions>
      <AgButton data-testid="draft-restore" @click="emit('restore')">
        {{ t('notebook.editor.draft.restore') }}
      </AgButton>
      <AgButton variant="secondary" data-testid="draft-discard" @click="emit('discard')">
        {{ t('notebook.editor.draft.discard') }}
      </AgButton>
    </template>
  </NotebookDialog>
</template>
