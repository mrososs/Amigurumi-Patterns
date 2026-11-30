<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Copy, Highlighter, Link2, LockKeyhole, StickyNote, Trash2 } from '@lucide/vue';
import type { HighlightColor } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import ColorPicker from './ColorPicker.vue';
import type { ToolbarRect } from '../composables/useSelectionToolbar.ts';

/**
 * Floating toolbar above the selected text (design 17): Highlight, Add note, Copy, Done, plus the five colours.
 * - `new`: the text is selected and not saved yet. `existing`: a saved highlight was tapped (recolour, note, remove).
 * - Copy is DISABLED for protected patterns and the toolbar says so ("deterrent": it cannot stop a screenshot).
 * - Guests see the actions disabled with a sign-in hint.
 */
const props = defineProps<{
  rect: ToolbarRect | null;
  color: HighlightColor;
  mode: 'new' | 'existing' | 'reattach';
  protectedPattern: boolean;
  signedIn: boolean;
  rtl: boolean;
  /** Visible viewport size, so the toolbar never leaves the screen. */
  viewport: { width: number; height: number };
}>();
const emit = defineEmits<{
  'update:color': [value: HighlightColor];
  highlight: [];
  note: [];
  attach: [];
  copy: [];
  remove: [];
  done: [];
}>();
const { t } = useI18n();

const WIDTH = 304;
const HEIGHT = 124;
const GAP = 14;
const MARGIN = 12;

const layout = computed(() => {
  const r = props.rect;
  if (!r) return null;
  const width = Math.min(WIDTH, props.viewport.width - MARGIN * 2);
  const centre = (r.left + r.right) / 2;
  const left = Math.min(
    Math.max(centre - width / 2, MARGIN),
    props.viewport.width - width - MARGIN,
  );
  const above = r.top - HEIGHT - GAP >= MARGIN;
  const top = above
    ? r.top - HEIGHT - GAP
    : Math.min(r.bottom + GAP, props.viewport.height - HEIGHT - MARGIN);
  // Logical positioning: distance from the inline-start edge, whatever the direction.
  const inlineStart = props.rtl ? props.viewport.width - (left + width) : left;
  const arrowLeft = Math.min(Math.max(centre - left, 20), width - 20);
  const arrowInline = props.rtl ? width - arrowLeft - 7 : arrowLeft - 7;
  return { width, top, inlineStart, arrowInline, above };
});

const actionsDisabled = computed(() => !props.signedIn);
const copyDisabled = computed(() => props.protectedPattern);
</script>

<template>
  <div
    v-if="layout"
    class="ag-seltool"
    role="toolbar"
    :aria-label="t('reader.selection.label')"
    :style="{
      insetBlockStart: `${layout.top}px`,
      insetInlineStart: `${layout.inlineStart}px`,
      inlineSize: `${layout.width}px`,
    }"
    @pointerdown.prevent
    @mousedown.prevent
  >
    <div class="ag-seltool__row">
      <button
        v-if="mode === 'reattach'"
        type="button"
        class="ag-seltool__act is-wide"
        :disabled="actionsDisabled"
        @click="emit('attach')"
      >
        <Link2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.reattach.attach') }}</span>
      </button>
      <button
        v-else-if="mode === 'new'"
        type="button"
        class="ag-seltool__act"
        :disabled="actionsDisabled"
        @click="emit('highlight')"
      >
        <Highlighter :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.selection.highlight') }}</span>
      </button>
      <button
        v-else
        type="button"
        class="ag-seltool__act"
        :disabled="actionsDisabled"
        @click="emit('remove')"
      >
        <Trash2 :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.selection.remove') }}</span>
      </button>
      <button
        v-if="mode !== 'reattach'"
        type="button"
        class="ag-seltool__act"
        :disabled="actionsDisabled"
        @click="emit('note')"
      >
        <StickyNote :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.selection.addNote') }}</span>
      </button>
      <button
        v-if="mode === 'new'"
        type="button"
        class="ag-seltool__act"
        :disabled="copyDisabled"
        :aria-disabled="copyDisabled"
        @click="emit('copy')"
      >
        <Copy :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.selection.copy') }}</span>
      </button>
      <button type="button" class="ag-seltool__act" @click="emit('done')">
        <Check :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span>{{ t('reader.selection.done') }}</span>
      </button>
    </div>
    <div v-if="mode !== 'reattach'" class="ag-seltool__colors">
      <ColorPicker
        :model-value="color"
        surface="dark"
        :dot="26"
        @update:model-value="emit('update:color', $event)"
      />
    </div>
    <p v-if="protectedPattern" class="ag-seltool__note">
      <LockKeyhole :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ t('reader.protection.copyOff') }}
    </p>
    <p v-else-if="!signedIn" class="ag-seltool__note">{{ t('reader.selection.signInNeeded') }}</p>
    <span
      class="ag-seltool__arrow"
      :class="{ 'is-below': !layout.above }"
      :style="{ insetInlineStart: `${layout.arrowInline}px` }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.ag-seltool {
  position: fixed;
  z-index: 30;
  display: flex;
  flex-direction: column;
  border-radius: var(--ag-radius-md);
  background: var(--ag-ink);
  color: var(--ag-bg);
  box-shadow: var(--ag-e2);
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
}
.ag-seltool__row {
  display: flex;
}
.ag-seltool__act {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-block-size: 56px;
  min-inline-size: 48px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: var(--ag-font-ui);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-seltool__act.is-wide {
  flex: 2;
}
.ag-seltool__act:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ag-seltool__act:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
  border-radius: var(--ag-radius-md);
}
.ag-seltool__colors {
  border-block-start: 1px solid color-mix(in srgb, var(--ag-bg) 18%, transparent);
  padding-block: 2px;
}
.ag-seltool__note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0;
  padding: 6px 12px 8px;
  border-block-start: 1px solid color-mix(in srgb, var(--ag-bg) 18%, transparent);
  font-family: var(--ag-font-ui);
  font-size: 11.5px;
  line-height: 1.4;
  text-align: center;
  opacity: 0.9;
}
.ag-seltool__arrow {
  position: absolute;
  inset-block-end: -6px;
  inline-size: 14px;
  block-size: 14px;
  background: var(--ag-ink);
  transform: rotate(45deg);
}
.ag-seltool__arrow.is-below {
  inset-block-end: auto;
  inset-block-start: -6px;
}
</style>
