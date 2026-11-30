<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MediaAsset } from '@amigurumi/contracts';
import { AgButton } from '@amigurumi/ui';
import FormField from '../../../shared/ui/FormField.vue';
import { slugify, type CategoryField, type CategoryForm, type FieldErrors } from '../model.ts';

const props = defineProps<{
  modelValue: CategoryForm;
  /** True while creating: the slug follows the English name until it is edited by hand. */
  isNew: boolean;
  errors: FieldErrors<CategoryField>;
  formError: string | null;
  saving: boolean;
  media: readonly MediaAsset[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: CategoryForm]; submit: [] }>();

const { t } = useI18n();
const slugTouched = ref(!props.isNew);
watch(
  () => props.isNew,
  (value) => {
    slugTouched.value = !value;
  },
);

function patch<K extends keyof CategoryForm>(key: K, value: CategoryForm[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
function onNameEn(value: string) {
  const next = { ...props.modelValue, nameEn: value };
  if (!slugTouched.value) next.slug = slugify(value);
  emit('update:modelValue', next);
}
function onSlug(value: string) {
  slugTouched.value = true;
  patch('slug', value);
}
const text = (event: Event) => (event.target as HTMLInputElement | HTMLTextAreaElement).value;
const required = (field: CategoryField) =>
  props.errors[field] ? t('adminShell.form.required') : null;
</script>

<template>
  <form class="adm-stack" novalidate @submit.prevent="emit('submit')">
    <FormField :label="t('adminMisc.categories.form.nameEn')" :error="required('nameEn')">
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input"
          type="text"
          lang="en"
          dir="ltr"
          maxlength="200"
          :value="modelValue.nameEn"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="onNameEn(text($event))"
        />
      </template>
    </FormField>
    <FormField :label="t('adminMisc.categories.form.nameAr')" :error="required('nameAr')">
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input"
          type="text"
          lang="ar"
          dir="rtl"
          maxlength="200"
          :value="modelValue.nameAr"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('nameAr', text($event))"
        />
      </template>
    </FormField>
    <FormField
      :label="t('adminMisc.categories.form.slug')"
      :hint="t('adminMisc.categories.form.slugHint')"
      :error="errors.slug ? (formError ?? t('adminShell.form.checkFields')) : null"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input adm-input--ltr"
          type="text"
          dir="ltr"
          maxlength="120"
          autocapitalize="none"
          spellcheck="false"
          :value="modelValue.slug"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="onSlug(text($event))"
        />
      </template>
    </FormField>
    <FormField :label="t('adminMisc.categories.form.descEn')" optional>
      <template #default="{ id, describedby }">
        <textarea
          :id="id"
          class="adm-textarea"
          lang="en"
          dir="ltr"
          rows="2"
          maxlength="400"
          :value="modelValue.descEn"
          :aria-describedby="describedby"
          @input="patch('descEn', text($event))"
        />
      </template>
    </FormField>
    <FormField :label="t('adminMisc.categories.form.descAr')" optional>
      <template #default="{ id, describedby }">
        <textarea
          :id="id"
          class="adm-textarea"
          lang="ar"
          dir="rtl"
          rows="2"
          maxlength="400"
          :value="modelValue.descAr"
          :aria-describedby="describedby"
          @input="patch('descAr', text($event))"
        />
      </template>
    </FormField>
    <FormField :label="t('adminMisc.categories.form.cover')" optional>
      <template #default="{ id }">
        <select
          :id="id"
          class="adm-select-input"
          :value="modelValue.coverMediaId"
          @change="patch('coverMediaId', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('adminMisc.categories.form.noCover') }}</option>
          <option v-for="asset in media" :key="asset.id" :value="asset.id">
            {{ asset.fileName }}
          </option>
        </select>
      </template>
    </FormField>
    <FormField
      :label="t('adminMisc.categories.form.order')"
      :hint="t('adminMisc.categories.form.orderHint')"
      :error="required('sortOrder')"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input adm-input--ltr"
          type="number"
          min="0"
          step="1"
          inputmode="numeric"
          :value="modelValue.sortOrder"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('sortOrder', Number(text($event)))"
        />
      </template>
    </FormField>

    <p v-if="formError && !errors.slug" class="adm-error" role="alert">{{ formError }}</p>
    <AgButton type="submit" class="adm-btn" :loading="saving">
      {{ t('adminMisc.categories.form.save') }}
    </AgButton>
  </form>
</template>
