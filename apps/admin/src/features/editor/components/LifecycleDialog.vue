<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import type { PatternStatus } from '@amigurumi/contracts';
import EditorDialog from './EditorDialog.vue';

const props = defineProps<{
  /** `null` keeps the dialog closed. */
  kind: 'archive' | 'restore' | null;
  status: PatternStatus;
  busy: boolean;
}>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();

const wasLive = computed(() => props.status === 'published' || props.status === 'scheduled');
</script>

<template>
  <EditorDialog
    :open="kind !== null"
    role="alertdialog"
    :title="
      kind === 'restore'
        ? t('adminEditor.lifecycle.restoreTitle')
        : t('adminEditor.lifecycle.archiveTitle')
    "
    :width="480"
    @close="!busy && emit('cancel')"
  >
    <template v-if="kind === 'archive'">
      <p class="ed-dialog__lead">{{ t('adminEditor.lifecycle.archiveBody') }}</p>
      <p v-if="wasLive" class="ed-warn" data-effect="live">
        {{ t('adminEditor.lifecycle.archiveLive') }}
      </p>
      <p class="ed-hint">{{ t('adminEditor.lifecycle.archiveKept') }}</p>
    </template>
    <template v-else>
      <p class="ed-dialog__lead">{{ t('adminEditor.lifecycle.restoreBody') }}</p>
    </template>

    <template #footer>
      <span class="ed-dialog__spacer" />
      <AgButton variant="secondary" data-autofocus :disabled="busy" @click="emit('cancel')">
        {{ t('actions.cancel') }}
      </AgButton>
      <AgButton
        :variant="kind === 'archive' ? 'danger' : 'primary'"
        :loading="busy"
        @click="emit('confirm')"
      >
        {{ kind === 'restore' ? t('adminEditor.header.restore') : t('adminEditor.header.archive') }}
      </AgButton>
    </template>
  </EditorDialog>
</template>
