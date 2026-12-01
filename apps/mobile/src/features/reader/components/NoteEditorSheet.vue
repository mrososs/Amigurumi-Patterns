<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonAlert } from '@ionic/vue';
import { Trash2 } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import type { HighlightColor } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { LocaleCode } from '@amigurumi/localization';
import BottomSheet from './BottomSheet.vue';
import NoteForm from './NoteForm.vue';

/** Add note (design 18) and edit note (design 19). Deleting asks for confirmation first. */
const props = defineProps<{
  open: boolean;
  mode: 'add' | 'edit';
  quote: string;
  initialBody: string;
  initialColor: HighlightColor;
  locale: LocaleCode;
  saving?: boolean;
}>();
const emit = defineEmits<{
  save: [value: { body: string; color: HighlightColor }];
  delete: [];
  close: [];
}>();
const { t } = useI18n();

const confirmOpen = ref(false);
const title = computed(() =>
  props.mode === 'add' ? t('reader.note.addTitle') : t('reader.note.editTitle'),
);
const alertButtons = computed(() => [
  { text: t('reader.note.cancel'), role: 'cancel' },
  {
    text: t('reader.note.delete'),
    role: 'destructive',
    handler: () => {
      emit('delete');
    },
  },
]);
</script>

<template>
  <BottomSheet
    :open="open"
    :title="title"
    :initial="0.8"
    hide-close
    protect-content
    @close="emit('close')"
  >
    <template v-if="mode === 'edit'" #head-extra>
      <button type="button" class="ag-note-delete" @click="confirmOpen = true">
        <Trash2 :size="iconSizes.inline + 2" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('reader.note.delete') }}
      </button>
    </template>
    <NoteForm
      :quote="quote"
      :initial-body="initialBody"
      :initial-color="initialColor"
      :locale="locale"
      :saving="saving"
      @save="emit('save', $event)"
      @cancel="emit('close')"
    />
    <ion-alert
      :is-open="confirmOpen"
      :header="t('reader.note.deleteTitle')"
      :message="t('reader.note.deleteBody')"
      :buttons="alertButtons"
      @did-dismiss="confirmOpen = false"
    />
  </BottomSheet>
</template>

<style scoped>
.ag-note-delete {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-block-size: 44px;
  padding-inline: 8px;
  border: 0;
  border-radius: 22px;
  background: transparent;
  color: var(--ag-error);
  font-family: var(--ag-font-ui);
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-note-delete:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
