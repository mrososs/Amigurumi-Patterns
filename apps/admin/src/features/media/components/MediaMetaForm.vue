<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import FormField from '../../../shared/ui/FormField.vue';
import { LICENSE_STATUSES, licenceKey, type MediaMeta, type MetaErrors } from '../model.ts';

const props = defineProps<{
  modelValue: MediaMeta;
  errors: MetaErrors;
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: MediaMeta] }>();
const { t } = useI18n();

function patch<K extends keyof MediaMeta>(key: K, value: MediaMeta[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
const input = (event: Event) => (event.target as HTMLInputElement | HTMLTextAreaElement).value;
</script>

<template>
  <div class="adm-stack">
    <p v-if="errors.alt" class="adm-error" role="alert">{{ t('adminMedia.uploadFlow.needAlt') }}</p>

    <FormField
      :label="t('adminMedia.detail.altAr')"
      :hint="t('adminMedia.detail.altHint')"
      :error="errors.altAr ? t('adminShell.form.checkFields') : null"
    >
      <template #default="{ id, describedby, invalid }">
        <textarea
          :id="id"
          class="adm-textarea"
          dir="rtl"
          lang="ar"
          rows="2"
          maxlength="300"
          :value="modelValue.altAr"
          :disabled="disabled"
          :aria-describedby="describedby"
          :aria-invalid="invalid || errors.alt === true"
          @input="patch('altAr', input($event))"
        />
      </template>
    </FormField>

    <FormField
      :label="t('adminMedia.detail.altEn')"
      :error="errors.altEn ? t('adminShell.form.checkFields') : null"
    >
      <template #default="{ id, describedby, invalid }">
        <textarea
          :id="id"
          class="adm-textarea"
          dir="ltr"
          lang="en"
          rows="2"
          maxlength="300"
          :value="modelValue.altEn"
          :disabled="disabled"
          :aria-describedby="describedby"
          :aria-invalid="invalid || errors.alt === true"
          @input="patch('altEn', input($event))"
        />
      </template>
    </FormField>

    <FormField :label="t('adminMedia.detail.licenceStatus')">
      <template #default="{ id }">
        <select
          :id="id"
          class="adm-select-input"
          :value="modelValue.licenseStatus"
          :disabled="disabled"
          @change="
            patch(
              'licenseStatus',
              ($event.target as HTMLSelectElement).value as MediaMeta['licenseStatus'],
            )
          "
        >
          <option v-for="status in LICENSE_STATUSES" :key="status" :value="status">
            {{ t(`adminMedia.licence.${licenceKey(status)}`) }}
          </option>
        </select>
      </template>
    </FormField>
    <p class="adm-hint">
      {{ t(`adminMedia.licence.meaning.${licenceKey(modelValue.licenseStatus)}`) }}
    </p>

    <FormField
      :label="t('adminMedia.detail.source')"
      :hint="t('adminMedia.detail.sourceHint')"
      :error="errors.licenseSource ? t('adminShell.form.checkFields') : null"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input"
          type="text"
          maxlength="200"
          :placeholder="t('adminMedia.licenceForm.sourcePlaceholder')"
          :value="modelValue.licenseSource"
          :disabled="disabled"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('licenseSource', input($event))"
        />
      </template>
    </FormField>

    <FormField :label="t('adminMedia.detail.notes')" optional>
      <template #default="{ id, describedby }">
        <textarea
          :id="id"
          class="adm-textarea"
          rows="2"
          maxlength="500"
          :value="modelValue.licenseNotes"
          :disabled="disabled"
          :aria-describedby="describedby"
          @input="patch('licenseNotes', input($event))"
        />
      </template>
    </FormField>
  </div>
</template>
