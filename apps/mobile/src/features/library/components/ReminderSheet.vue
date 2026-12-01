<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonAlert } from '@ionic/vue';
import { useI18n } from 'vue-i18n';
import type { PatternSummary } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';
import BottomSheet from '../../reader/components/BottomSheet.vue';
import type { ReminderDraft, ReminderInput } from '../lib/reminders.ts';
import ReminderForm from './ReminderForm.vue';

/** New and edit reminder sheet. Deleting asks for confirmation first. */
const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  initial: ReminderDraft;
  patterns: readonly PatternSummary[];
  locale: LocaleCode;
  saving: boolean;
}>();
const emit = defineEmits<{
  save: [input: ReminderInput];
  delete: [];
  close: [];
}>();
const { t } = useI18n();

const confirmOpen = ref(false);
const buttons = computed(() => [
  { text: t('library.reminders.cancel'), role: 'cancel' },
  {
    text: t('library.reminders.delete'),
    role: 'destructive',
    handler: () => {
      emit('delete');
    },
  },
]);
const title = computed(() =>
  props.mode === 'create' ? t('library.reminders.newTitle') : t('library.reminders.editTitle'),
);
</script>

<template>
  <BottomSheet :open="open" :title="title" :initial="0.9" @close="emit('close')">
    <ReminderForm
      :initial="initial"
      :patterns="patterns"
      :locale="locale"
      :mode="mode"
      :saving="saving"
      @save="emit('save', $event)"
      @cancel="emit('close')"
      @delete="confirmOpen = true"
    />
    <ion-alert
      :is-open="confirmOpen"
      :header="t('library.reminders.deleteTitle')"
      :message="t('library.reminders.deleteBody')"
      :buttons="buttons"
      @did-dismiss="confirmOpen = false"
    />
  </BottomSheet>
</template>
