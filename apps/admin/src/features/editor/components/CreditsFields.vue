<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Plus, Trash2 } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';
import { useFieldErrors } from '../composables/useFieldErrors.ts';
import { newCreditKey } from '../model/form.ts';
import FormField from './FormField.vue';

const { t } = useI18n();
const { draft, canEdit } = useEditorContext();
const { errorFor, touch } = useFieldErrors();
const form = draft.form;

const MAX = 10;

function add() {
  if (form.credits.length < MAX) form.credits.push({ key: newCreditKey(), label: '', url: '' });
}
function remove(index: number) {
  form.credits.splice(index, 1);
}
</script>

<template>
  <div class="ed-stack">
    <FormField
      :label="t('adminEditor.credits.designer')"
      required
      :error="errorFor('designerName')"
    >
      <template #default="{ id, describedBy, invalid }">
        <input
          :id="id"
          v-model="form.designerName"
          class="ed-input"
          type="text"
          maxlength="120"
          dir="auto"
          :disabled="!canEdit"
          :aria-invalid="invalid"
          :aria-describedby="describedBy"
          @blur="touch('designerName')"
        />
      </template>
    </FormField>
    <FormField
      :label="t('adminEditor.credits.designerUrl')"
      :hint="t('adminEditor.credits.urlHint')"
      :error="errorFor('designerUrl')"
    >
      <template #default="{ id, describedBy, invalid }">
        <input
          :id="id"
          v-model="form.designerUrl"
          class="ed-input"
          type="url"
          dir="ltr"
          placeholder="https://"
          :disabled="!canEdit"
          :aria-invalid="invalid"
          :aria-describedby="describedBy"
          @blur="touch('designerUrl')"
        />
      </template>
    </FormField>

    <fieldset class="ed-fieldset">
      <legend class="ed-field__label">{{ t('adminEditor.credits.sources') }}</legend>
      <p v-if="form.credits.length === 0" class="ed-hint">{{ t('adminEditor.credits.none') }}</p>
      <div v-for="(credit, index) in form.credits" :key="credit.key" class="ed-credit">
        <input
          v-model="credit.label"
          class="ed-input"
          type="text"
          maxlength="200"
          dir="auto"
          :disabled="!canEdit"
          :aria-label="t('adminEditor.credits.label', { n: index + 1 })"
          :placeholder="t('adminEditor.credits.labelPlaceholder')"
        />
        <input
          v-model="credit.url"
          class="ed-input"
          type="url"
          dir="ltr"
          placeholder="https://"
          :disabled="!canEdit"
          :aria-label="t('adminEditor.credits.url', { n: index + 1 })"
        />
        <button
          v-if="canEdit"
          class="ed-icon-btn"
          type="button"
          :aria-label="t('adminEditor.credits.remove', { n: index + 1 })"
          @click="remove(index)"
        >
          <Trash2 :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
      </div>
      <p v-if="errorFor('credits')" class="ed-error" role="alert">{{ errorFor('credits') }}</p>
      <AgButton
        v-if="canEdit"
        size="sm"
        variant="secondary"
        :disabled="form.credits.length >= MAX"
        @click="add"
      >
        <Plus :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminEditor.credits.add') }}
      </AgButton>
    </fieldset>
  </div>
</template>
