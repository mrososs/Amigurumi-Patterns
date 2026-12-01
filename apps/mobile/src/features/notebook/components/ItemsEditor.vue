<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDown, ChevronUp, Plus, Square, SquareCheck, Trash2 } from '@lucide/vue';
import type { ChecklistItem } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { AgButton } from '@amigurumi/ui';
import { NOTEBOOK_LIMITS, moveItem, newItem } from '../lib/model.ts';
import type { NoteErrors } from '../lib/validation.ts';

/**
 * Checklist and shopping-list rows: tick, text, (quantity on shopping lists), move up / down and remove, plus "Add item".
 * Enter in a row adds the next one. Reordering uses buttons, so it works without dragging.
 */
const items = defineModel<ChecklistItem[]>({ required: true });
const props = defineProps<{ shopping: boolean; errors: NoteErrors }>();
const { t } = useI18n();

const root = ref<HTMLElement | null>(null);

function patch(index: number, change: Partial<ChecklistItem>): void {
  items.value = items.value.map((item, i) => (i === index ? { ...item, ...change } : item));
}
function remove(index: number): void {
  items.value = items.value.filter((_, i) => i !== index);
}
function move(index: number, delta: -1 | 1): void {
  items.value = moveItem(items.value, index, delta);
}
async function add(after: number = items.value.length - 1): Promise<void> {
  if (items.value.length >= NOTEBOOK_LIMITS.items) return;
  const next = [...items.value];
  next.splice(after + 1, 0, newItem());
  items.value = next;
  await nextTick();
  root.value?.querySelectorAll<HTMLInputElement>('[data-item-text]')[after + 1]?.focus();
}
const textError = (index: number): string | undefined => {
  const issue = props.errors[`items.${index}.text`];
  return issue ? t(issue.key, issue.params ?? {}) : undefined;
};
const quantityError = (index: number): string | undefined => {
  const issue = props.errors[`items.${index}.quantity`];
  return issue ? t(issue.key, issue.params ?? {}) : undefined;
};
</script>

<template>
  <div ref="root" class="nb-items" data-testid="items-editor">
    <ul class="nb-items__list">
      <li v-for="(item, index) in items" :key="item.id" class="nb-item" data-testid="item-row">
        <div class="nb-item__line">
          <button
            type="button"
            class="nb-item__check"
            role="checkbox"
            :aria-checked="item.done"
            :aria-label="t('notebook.editor.items.done')"
            @click="patch(index, { done: !item.done })"
          >
            <SquareCheck
              v-if="item.done"
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
            <Square
              v-else
              :size="iconSizes.default"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
          </button>
          <input
            class="nb-item__text"
            data-item-text
            type="text"
            :value="item.text"
            :maxlength="NOTEBOOK_LIMITS.itemText + 20"
            :placeholder="t('notebook.editor.items.placeholder')"
            :aria-label="t('notebook.editor.items.placeholder')"
            :aria-invalid="textError(index) ? 'true' : undefined"
            @input="patch(index, { text: ($event.target as HTMLInputElement).value })"
            @keydown.enter.prevent="add(index)"
          />
        </div>
        <p v-if="textError(index)" class="nb-error" role="alert">{{ textError(index) }}</p>
        <div class="nb-item__line nb-item__line--tools">
          <input
            v-if="shopping"
            class="nb-item__qty"
            type="text"
            :value="item.quantity ?? ''"
            :placeholder="t('notebook.editor.items.quantityPlaceholder')"
            :aria-label="t('notebook.editor.items.quantity')"
            :aria-invalid="quantityError(index) ? 'true' : undefined"
            @input="patch(index, { quantity: ($event.target as HTMLInputElement).value || null })"
          />
          <span class="nb-item__spacer" />
          <button
            type="button"
            class="nb-item__tool"
            :disabled="index === 0"
            :aria-label="t('notebook.editor.items.moveUp')"
            data-testid="item-up"
            @click="move(index, -1)"
          >
            <ChevronUp :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="nb-item__tool"
            :disabled="index === items.length - 1"
            :aria-label="t('notebook.editor.items.moveDown')"
            data-testid="item-down"
            @click="move(index, 1)"
          >
            <ChevronDown :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="nb-item__tool is-danger"
            :aria-label="t('notebook.editor.items.remove')"
            data-testid="item-remove"
            @click="remove(index)"
          >
            <Trash2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </button>
        </div>
        <p v-if="quantityError(index)" class="nb-error" role="alert">{{ quantityError(index) }}</p>
      </li>
    </ul>
    <AgButton
      variant="soft"
      block
      :disabled="items.length >= NOTEBOOK_LIMITS.items"
      data-testid="item-add"
      @click="add()"
    >
      <Plus :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ t('notebook.editor.items.add') }}
    </AgButton>
  </div>
</template>

<style scoped>
.nb-items {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
}
.nb-items__list {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.nb-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 8px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
}
.nb-item__line {
  display: flex;
  align-items: center;
  gap: 4px;
}
.nb-item__line--tools {
  justify-content: flex-end;
}
.nb-item__spacer {
  flex: 1;
}
.nb-item__check,
.nb-item__tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  inline-size: var(--ag-target);
  block-size: var(--ag-target);
  padding: 0;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-ink2);
  cursor: pointer;
}
.nb-item__check[aria-checked='true'] {
  color: var(--ag-success);
}
.nb-item__tool.is-danger {
  color: var(--ag-error);
}
.nb-item__tool:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.nb-item__check:focus-visible,
.nb-item__tool:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.nb-item__text,
.nb-item__qty {
  min-inline-size: 0;
  min-block-size: var(--ag-target);
  padding-inline: 8px;
  border: 0;
  border-radius: var(--ag-radius-sm);
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15px;
}
.nb-item__text {
  flex: 1;
}
.nb-item__qty {
  flex: 1 1 8em;
  max-inline-size: 14em;
  border: 1px solid var(--ag-line);
  background: var(--ag-sunk);
  font-size: 14px;
}
.nb-item__text:focus-visible,
.nb-item__qty:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -1px;
}
.nb-item__text::placeholder,
.nb-item__qty::placeholder {
  color: var(--ag-mut);
}
</style>
