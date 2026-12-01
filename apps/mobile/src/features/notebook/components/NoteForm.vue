<script setup lang="ts">
import { useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { NOTEBOOK_CATEGORIES, type NotebookNoteType } from '@amigurumi/contracts';
import { AgChip, AgInput, AgSwitch } from '@amigurumi/ui';
import { NOTE_TYPES, isListType, retype, type NoteFields } from '../lib/model.ts';
import type { NoteErrors } from '../lib/validation.ts';
import DueField from './DueField.vue';
import ItemsEditor from './ItemsEditor.vue';
import NoteColorPicker from './NoteColorPicker.vue';
import ReminderField from './ReminderField.vue';
import '../notebook.css';

/**
 * The note editor fields for every type: title, text, (customer for deliveries), (items for lists), category, colour,
 * due date, reminder, pin and, when editing, "completed". Errors arrive keyed by the contract `path` and are translated.
 */
const model = defineModel<NoteFields>({ required: true });
const props = defineProps<{ errors: NoteErrors; mode: 'create' | 'edit' }>();
const { t } = useI18n();
const categoryId = useId();

function set<K extends keyof NoteFields>(key: K, value: NoteFields[K]): void {
  model.value = { ...model.value, [key]: value };
}
function setType(type: NotebookNoteType): void {
  if (type !== model.value.type) model.value = retype(model.value, type);
}
function message(path: string): string | undefined {
  const issue = props.errors[path];
  return issue ? t(issue.key, issue.params ?? {}) : undefined;
}
const customer = (): string => model.value.customerName ?? '';
</script>

<template>
  <div class="nb-form" data-testid="note-form">
    <div class="nb-form__group" role="radiogroup" :aria-label="t('notebook.editor.typeLabel')">
      <AgChip
        v-for="type in NOTE_TYPES"
        :key="type"
        role="radio"
        :selected="model.type === type"
        :aria-checked="model.type === type"
        :data-testid="`type-${type}`"
        @click="setType(type)"
      >
        {{ t(`notebook.types.${type}`) }}
      </AgChip>
    </div>

    <AgInput
      :model-value="model.title"
      :label="t('notebook.editor.titleLabel')"
      :placeholder="t('notebook.editor.titlePlaceholder')"
      :error="message('title')"
      data-testid="field-title"
      @update:model-value="set('title', $event)"
    />

    <AgInput
      v-if="model.type === 'delivery'"
      :model-value="customer()"
      :label="t('notebook.editor.customerLabel')"
      :placeholder="t('notebook.editor.customerPlaceholder')"
      :error="message('customerName')"
      data-testid="field-customer"
      @update:model-value="set('customerName', $event)"
    />

    <section v-if="isListType(model.type)" class="nb-form__group-block">
      <h2 class="nb-form__heading">
        {{
          model.type === 'shopping'
            ? t('notebook.editor.items.shoppingTitle')
            : t('notebook.editor.items.title')
        }}
      </h2>
      <p v-if="message('items')" class="nb-error" role="alert">{{ message('items') }}</p>
      <ItemsEditor
        :model-value="model.items"
        :shopping="model.type === 'shopping'"
        :errors="errors"
        @update:model-value="set('items', $event)"
      />
    </section>

    <AgInput
      :model-value="model.body"
      multiline
      :rows="4"
      :label="t('notebook.editor.bodyLabel')"
      :placeholder="t('notebook.editor.bodyPlaceholder')"
      :error="message('body')"
      data-testid="field-body"
      @update:model-value="set('body', $event)"
    />

    <DueField :model-value="model.dueDate" @update:model-value="set('dueDate', $event)" />
    <ReminderField
      :model-value="model.reminder"
      :due-date="model.dueDate"
      :error="message('reminder')"
      @update:model-value="set('reminder', $event)"
    />

    <div class="nb-form__field">
      <label class="nb-label" :for="categoryId">{{ t('notebook.editor.categoryLabel') }}</label>
      <select
        :id="categoryId"
        class="nb-native"
        :value="model.category"
        data-testid="field-category"
        @change="
          set('category', ($event.target as HTMLSelectElement).value as NoteFields['category'])
        "
      >
        <option v-for="category in NOTEBOOK_CATEGORIES" :key="category" :value="category">
          {{ t(`notebook.categories.${category}`) }}
        </option>
      </select>
    </div>

    <div class="nb-form__field">
      <span class="nb-label">{{ t('notebook.editor.colorLabel') }}</span>
      <NoteColorPicker :model-value="model.color" @update:model-value="set('color', $event)" />
    </div>

    <div class="nb-form__switches">
      <AgSwitch
        :model-value="model.pinned"
        :label="t('notebook.editor.pin')"
        data-testid="field-pinned"
        @update:model-value="set('pinned', $event)"
      />
      <AgSwitch
        v-if="mode === 'edit'"
        :model-value="model.completed"
        :label="t('notebook.editor.completedToggle')"
        data-testid="field-completed"
        @update:model-value="set('completed', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.nb-form {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-4);
}
.nb-form__group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.nb-form__group :deep(.ag-chip) {
  min-block-size: 44px;
}
.nb-form__group :deep(.ag-chip.is-selected) {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.nb-form__group-block {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
}
.nb-form__heading {
  margin: 0;
  color: var(--ag-ink2);
  font-size: 13px;
  font-weight: 700;
}
.nb-form__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.nb-form__switches {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
}
</style>
