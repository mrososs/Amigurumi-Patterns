<script setup lang="ts">
import { computed } from 'vue';
import { IonContent, IonModal } from '@ionic/vue';
import { X } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useProtectedScope } from '../../../native/useProtection.ts';
import IconButton from './IconButton.vue';

/**
 * The design's bottom sheet (rounded top, grab handle, title row) on top of `ion-modal` with breakpoints.
 * Content scrolls inside; closing by swipe, backdrop tap, Escape or the close button all emit `close`.
 * `protectContent` holds a native content-protection scope while the sheet is open (a sheet that shows pattern
 * instructions, quotes or the contents list). Inside a protected route this is redundant on purpose: scopes are
 * reference counted, so opening or closing the sheet never touches the native flag.
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    /** Initial height as a fraction of the screen. */
    initial?: number;
    /** Hide the close button (the sheet has its own actions). */
    hideClose?: boolean;
    /** The sheet shows protected pattern content. */
    protectContent?: boolean;
  }>(),
  { initial: 0.75, hideClose: false, protectContent: false },
);
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
useProtectedScope('sheet', () => props.open && props.protectContent);

const breakpoints = computed(() => [0, props.initial, 0.95]);
</script>

<template>
  <ion-modal
    class="ag-sheet"
    :is-open="open"
    :initial-breakpoint="initial"
    :breakpoints="breakpoints"
    handle-behavior="cycle"
    @did-dismiss="emit('close')"
  >
    <ion-content class="ag-sheet__content">
      <div class="ag-sheet__head">
        <h2 class="ag-sheet__title">{{ title }}</h2>
        <slot name="head-extra" />
        <IconButton v-if="!hideClose" :label="t('actions.close')" size="sm" @click="emit('close')">
          <X :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </IconButton>
      </div>
      <div class="ag-sheet__body"><slot /></div>
    </ion-content>
  </ion-modal>
</template>

<style>
ion-modal.ag-sheet {
  --background: var(--ag-surf);
  --border-radius: var(--ag-radius-xl) var(--ag-radius-xl) 0 0;
  --backdrop-opacity: 0.42;
  --box-shadow: var(--ag-e3);
  color: var(--ag-ink);
}
ion-modal.ag-sheet::part(handle) {
  background: var(--ag-line2);
  inline-size: 40px;
  block-size: 4px;
}
.ag-sheet__content {
  --background: var(--ag-surf);
  --padding-top: 0;
  --padding-bottom: 0;
}
.ag-sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-2);
  padding: var(--ag-space-4) var(--ag-space-5) var(--ag-space-1);
}
.ag-sheet__title {
  flex: 1;
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 19px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ag-ink);
}
.ag-sheet__body {
  padding: 0 var(--ag-space-5) calc(var(--ag-space-6) + var(--ag-safe-bottom));
}
</style>
