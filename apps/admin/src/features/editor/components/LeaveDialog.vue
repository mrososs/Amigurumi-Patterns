<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import EditorDialog from './EditorDialog.vue';

defineProps<{ open: boolean }>();
const emit = defineEmits<{ answer: [leave: boolean] }>();
const { t } = useI18n();
</script>

<template>
  <EditorDialog
    :open="open"
    role="alertdialog"
    :title="t('adminEditor.leave.title')"
    :width="440"
    @close="emit('answer', false)"
  >
    <p class="ed-dialog__lead">{{ t('adminEditor.leave.body') }}</p>
    <template #footer>
      <span class="ed-dialog__spacer" />
      <AgButton variant="secondary" data-autofocus @click="emit('answer', false)">
        {{ t('adminEditor.leave.stay') }}
      </AgButton>
      <AgButton variant="danger" @click="emit('answer', true)">
        {{ t('adminEditor.leave.discard') }}
      </AgButton>
    </template>
  </EditorDialog>
</template>
