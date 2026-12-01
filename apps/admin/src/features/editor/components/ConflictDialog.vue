<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import { formatDate, formatTime } from '@amigurumi/localization';
import { useEditorContext } from '../composables/context.ts';
import type { SaveOutcome } from '../composables/usePatternDraft.ts';
import EditorDialog from './EditorDialog.vue';

const emit = defineEmits<{ kept: [outcome: SaveOutcome] }>();
const { t } = useI18n();
const { draft, uiLocale } = useEditorContext();

const busy = ref<'reload' | 'keep' | null>(null);
const conflict = computed(() => draft.conflict.value);
const theirs = computed(() => conflict.value?.theirs ?? null);

async function reload() {
  busy.value = 'reload';
  try {
    await draft.reloadTheirs();
  } finally {
    busy.value = null;
  }
}

async function keep() {
  busy.value = 'keep';
  try {
    emit('kept', await draft.keepMine());
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <EditorDialog
    :open="draft.conflictOpen.value"
    role="alertdialog"
    persistent
    :title="t('adminEditor.conflict.title')"
    :width="520"
  >
    <p class="ed-dialog__lead">{{ t('adminEditor.conflict.body') }}</p>

    <p v-if="conflict?.loading" class="ed-hint" role="status">
      {{ t('adminEditor.conflict.loading') }}
    </p>
    <p v-else-if="conflict?.failed" class="ed-error" role="alert">
      {{ t('adminEditor.conflict.failed') }}
    </p>
    <dl v-else-if="theirs" class="ed-conflict__facts">
      <dt>{{ t('adminEditor.conflict.theirs') }}</dt>
      <dd dir="auto">{{ theirs.title }}</dd>
      <dt>{{ t('adminEditor.conflict.updated') }}</dt>
      <dd>
        {{ formatDate(theirs.updatedAt, uiLocale) }}, {{ formatTime(theirs.updatedAt, uiLocale) }}
      </dd>
      <dt>{{ t('adminEditor.conflict.revision') }}</dt>
      <dd>{{ theirs.article.revision }}</dd>
    </dl>

    <ul class="ed-conflict__choices">
      <li>
        <strong>{{ t('adminEditor.conflict.reload') }}</strong>
        <span class="ed-hint">{{ t('adminEditor.conflict.reloadHint') }}</span>
      </li>
      <li>
        <strong>{{ t('adminEditor.conflict.keep') }}</strong>
        <span class="ed-hint">{{ t('adminEditor.conflict.keepHint') }}</span>
      </li>
    </ul>

    <template #footer>
      <AgButton variant="ghost" :disabled="busy !== null" @click="draft.closeConflict()">
        {{ t('adminEditor.conflict.decideLater') }}
      </AgButton>
      <span class="ed-dialog__spacer" />
      <AgButton
        variant="secondary"
        data-autofocus
        :loading="busy === 'reload'"
        :disabled="busy !== null || conflict?.loading"
        @click="reload"
      >
        {{ t('adminEditor.conflict.reload') }}
      </AgButton>
      <AgButton
        variant="danger"
        :loading="busy === 'keep'"
        :disabled="busy !== null || conflict?.loading"
        @click="keep"
      >
        {{ t('adminEditor.conflict.keep') }}
      </AgButton>
    </template>
  </EditorDialog>
</template>
