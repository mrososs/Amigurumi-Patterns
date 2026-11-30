<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import { linkProblem, normalizeLinkInput } from '../model/link.ts';
import EditorDialog from './EditorDialog.vue';

const props = defineProps<{ open: boolean; href: string | null }>();
const emit = defineEmits<{ close: []; apply: [href: string]; remove: [] }>();
const { t } = useI18n();

const value = ref('');
const touched = ref(false);
watch(
  () => props.open,
  (open) => {
    if (open) {
      value.value = props.href ?? '';
      touched.value = false;
    }
  },
  { immediate: true },
);

const problem = computed(() => linkProblem(value.value));
const message = computed(() =>
  touched.value && problem.value ? t(`adminEditor.link.problem.${problem.value}`) : '',
);

function submit() {
  touched.value = true;
  if (problem.value) return;
  emit('apply', normalizeLinkInput(value.value));
}
</script>

<template>
  <EditorDialog
    :open="open"
    :title="t('adminEditor.link.title')"
    :width="440"
    @close="emit('close')"
  >
    <form class="ed-form" novalidate @submit.prevent="submit">
      <label class="ed-field">
        <span class="ed-field__label">{{ t('adminEditor.link.url') }}</span>
        <input
          v-model="value"
          class="ed-input"
          type="text"
          inputmode="url"
          dir="ltr"
          autocomplete="off"
          placeholder="https://"
          data-autofocus
          :aria-invalid="message !== ''"
          :aria-describedby="message ? 'link-error' : undefined"
        />
      </label>
      <p class="ed-hint">{{ t('adminEditor.link.hint') }}</p>
      <p v-if="message" id="link-error" class="ed-error" role="alert">{{ message }}</p>
      <div class="ed-dialog__actions">
        <AgButton v-if="href" variant="ghost" @click="emit('remove')">
          {{ t('adminEditor.link.remove') }}
        </AgButton>
        <span class="ed-dialog__spacer" />
        <AgButton variant="secondary" @click="emit('close')">{{ t('actions.cancel') }}</AgButton>
        <AgButton type="submit">{{ t('adminEditor.link.apply') }}</AgButton>
      </div>
    </form>
  </EditorDialog>
</template>
