<script setup lang="ts">
import { computed } from 'vue';
import { IonActionSheet } from '@ionic/vue';
import { LOCALES, type LocaleCode } from '@amigurumi/localization';
import { useLocale } from '../../../shared/components/useLocale.ts';

/** Language chooser (`ion-action-sheet`). Each language is listed in its own script. */
defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; select: [locale: LocaleCode] }>();
const { t, locale } = useLocale();

const buttons = computed(() => [
  ...LOCALES.map((code) => ({
    text: t(`language.${code}`),
    role: code === locale.value ? 'selected' : undefined,
    cssClass: code === locale.value ? 'mb-action-selected' : undefined,
    handler: () => {
      emit('select', code);
    },
  })),
  { text: t('actions.cancel'), role: 'cancel' },
]);
</script>

<template>
  <ion-action-sheet
    :is-open="open"
    :header="t('language.label')"
    :buttons="buttons"
    @did-dismiss="emit('close')"
  />
</template>
