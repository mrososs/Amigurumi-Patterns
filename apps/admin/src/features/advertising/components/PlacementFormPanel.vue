<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { AgButton } from '@amigurumi/ui';
import FormField from '../../../shared/ui/FormField.vue';
import SwitchToggle from '../../../shared/ui/SwitchToggle.vue';
import type { PlacementField, PlacementForm } from '../model.ts';

const props = defineProps<{
  modelValue: PlacementForm;
  errors: Partial<Record<PlacementField, true>>;
  formError: string | null;
  saving: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [form: PlacementForm]; submit: [] }>();
const { t } = useI18n();

function patch<K extends keyof PlacementForm>(key: K, value: PlacementForm[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
const text = (e: Event) => (e.target as HTMLInputElement).value;
const check = (field: PlacementField) =>
  props.errors[field] ? t('adminShell.form.checkFields') : null;
</script>

<template>
  <form class="adm-stack" novalidate @submit.prevent="emit('submit')">
    <div class="line">
      <span class="line__label">{{ t('adminMisc.advertising.enabled') }}</span>
      <SwitchToggle
        :model-value="modelValue.enabled"
        :label="t('adminMisc.advertising.enabled')"
        @update:model-value="patch('enabled', $event)"
      />
    </div>

    <FormField :label="t('adminMisc.advertising.format.label')">
      <template #default="{ id }">
        <select
          :id="id"
          class="adm-select-input"
          :value="modelValue.format"
          @change="
            patch(
              'format',
              ($event.target as HTMLSelectElement).value === 'banner' ? 'banner' : 'native',
            )
          "
        >
          <option value="native">{{ t('adminMisc.advertising.format.native') }}</option>
          <option value="banner">{{ t('adminMisc.advertising.format.banner') }}</option>
        </select>
      </template>
    </FormField>

    <FormField
      :label="t('adminMisc.advertising.unitId')"
      :hint="t('adminMisc.advertising.unitHint')"
      :error="check('adUnitId')"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input adm-input--ltr"
          dir="ltr"
          maxlength="80"
          spellcheck="false"
          :value="modelValue.adUnitId"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('adUnitId', text($event))"
        />
      </template>
    </FormField>

    <div class="line">
      <div>
        <div class="line__label">{{ t('adminMisc.advertising.testMode') }}</div>
        <div class="adm-hint">{{ t('adminMisc.advertising.testHint') }}</div>
      </div>
      <SwitchToggle
        :model-value="modelValue.testMode"
        :label="t('adminMisc.advertising.testMode')"
        @update:model-value="patch('testMode', $event)"
      />
    </div>

    <FormField
      v-if="modelValue.slot === 'explore-grid'"
      :label="t('adminMisc.advertising.everyNth')"
      :hint="t('adminMisc.advertising.everyNthHint')"
      :error="check('everyNth')"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input adm-input--ltr"
          type="number"
          min="2"
          max="20"
          step="1"
          :value="modelValue.everyNth"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('everyNth', Number(text($event)))"
        />
      </template>
    </FormField>

    <FormField
      :label="t('adminMisc.advertising.reservedHeight')"
      :hint="t('adminMisc.advertising.reservedHint')"
      :error="check('reservedHeight')"
    >
      <template #default="{ id, describedby, invalid }">
        <input
          :id="id"
          class="adm-input adm-input--ltr"
          type="number"
          min="50"
          max="400"
          step="2"
          :value="modelValue.reservedHeight"
          :aria-describedby="describedby"
          :aria-invalid="invalid"
          @input="patch('reservedHeight', Number(text($event)))"
        />
      </template>
    </FormField>

    <p v-if="formError" class="adm-error" role="alert">{{ formError }}</p>
    <AgButton type="submit" class="adm-btn" :loading="saving">{{
      t('adminMisc.advertising.save')
    }}</AgButton>
  </form>
</template>

<style scoped>
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-3);
}
.line__label {
  font-size: 14px;
  font-weight: 700;
}
</style>
