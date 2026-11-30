<script setup lang="ts">
import { computed, ref, toRef, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { AlertTriangle, CircleHelp } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFocusTrap } from '../composables/useFocusTrap.ts';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    confirmLabel: string;
    cancelLabel?: string;
    /** `danger` paints the confirm button and icon in the error colour. */
    tone?: 'danger' | 'primary';
    /** Disables every control while the action is running. */
    busy?: boolean;
    /** Inline error shown in the dialog when the action failed. */
    error?: string | null;
  }>(),
  { cancelLabel: undefined, tone: 'primary', busy: false, error: null },
);

const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();

const id = useId();
const titleId = `${id}-title`;
const bodyId = `${id}-body`;
const panel = ref<HTMLElement | null>(null);

function requestCancel() {
  if (!props.busy) emit('cancel');
}

useFocusTrap(panel, toRef(props, 'open'), {
  onEscape: requestCancel,
  // Land on the safe choice (cancel), never on the destructive button.
  initialFocus: () => panel.value?.querySelector<HTMLElement>('[data-autofocus]'),
});

const icon = computed(() => (props.tone === 'danger' ? AlertTriangle : CircleHelp));
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="dlg-scrim" @mousedown.self="requestCancel">
      <div
        ref="panel"
        class="dlg"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="bodyId"
        tabindex="-1"
      >
        <span class="dlg__icon" :class="`dlg__icon--${tone}`" aria-hidden="true">
          <component :is="icon" :size="24" :stroke-width="ICON_STROKE" />
        </span>
        <h2 :id="titleId" class="dlg__title">{{ title }}</h2>
        <div :id="bodyId" class="dlg__body"><slot /></div>
        <div v-if="$slots.tip" class="dlg__tip">
          <AlertTriangle :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
          <span><slot name="tip" /></span>
        </div>
        <p v-if="error" class="dlg__error" role="alert">{{ error }}</p>
        <div class="dlg__actions">
          <AgButton
            variant="secondary"
            class="adm-btn"
            :disabled="busy"
            data-autofocus
            @click="requestCancel"
          >
            {{ cancelLabel ?? t('actions.cancel') }}
          </AgButton>
          <slot name="actions" />
          <AgButton
            :variant="tone === 'danger' ? 'danger' : 'primary'"
            class="adm-btn"
            :loading="busy"
            @click="emit('confirm')"
          >
            {{ confirmLabel }}
          </AgButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.dlg-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--ag-space-4);
  background: rgba(43, 31, 30, 0.45);
}
.dlg {
  inline-size: min(440px, 100%);
  max-block-size: 100%;
  overflow-y: auto;
  padding: 26px;
  border-radius: 20px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e3);
  font-family: var(--ag-font-ui);
}
.dlg:focus {
  outline: none;
}
.dlg__icon {
  display: grid;
  place-items: center;
  inline-size: 48px;
  block-size: 48px;
  border-radius: 50%;
}
.dlg__icon--danger {
  background: color-mix(in srgb, var(--ag-error) 14%, var(--ag-surf));
  color: var(--ag-error);
}
.dlg__icon--primary {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.dlg__title {
  margin: 16px 0 6px;
  font-family: var(--ag-font-display);
  font-weight: 600;
  font-size: 21px;
}
.dlg__body {
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--ag-ink2);
}
.dlg__tip {
  display: flex;
  gap: var(--ag-space-2);
  margin-block-start: 14px;
  padding: 10px 12px;
  border-radius: var(--ag-radius-md);
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-size: 13px;
}
.dlg__error {
  margin: 14px 0 0;
  padding: 10px 12px;
  border-radius: var(--ag-radius-md);
  background: color-mix(in srgb, var(--ag-error) 12%, var(--ag-surf));
  color: var(--ag-error);
  font-size: 13px;
  font-weight: 600;
}
.dlg__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-3);
  justify-content: flex-end;
  margin-block-start: var(--ag-space-5);
}
</style>
