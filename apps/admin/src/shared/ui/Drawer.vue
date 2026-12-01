<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useFocusTrap } from '../composables/useFocusTrap.ts';
import { useMediaQuery } from '../composables/useMediaQuery.ts';

/**
 * A detail or form panel. On wide screens (>= 1180px) it sits beside the list as a card; below that it becomes
 * a modal sheet with a focus trap, Escape to close and focus returned to the opener.
 */
const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    closeLabel?: string;
    width?: string;
  }>(),
  { closeLabel: undefined, width: '340px' },
);
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();

const wide = useMediaQuery('(min-width: 1180px)');
const modal = computed(() => props.open && !wide.value);
const panel = ref<HTMLElement | null>(null);
const titleId = `${useId()}-title`;

useFocusTrap(panel, modal, {
  onEscape: () => {
    emit('close');
  },
});
</script>

<template>
  <aside
    v-if="open && wide"
    class="adm-card drawer drawer--inline"
    :style="{ inlineSize: width }"
    :aria-labelledby="titleId"
  >
    <header class="adm-card__head">
      <h2 :id="titleId" class="adm-card__title">{{ title }}</h2>
      <button
        type="button"
        class="adm-icon-btn"
        :aria-label="closeLabel ?? t('adminShell.dialog.close')"
        @click="emit('close')"
      >
        <X :size="iconSizes.default" :stroke-width="ICON_STROKE" />
      </button>
    </header>
    <slot />
  </aside>

  <Teleport to="body">
    <div v-if="modal" class="drawer-scrim" @mousedown.self="emit('close')">
      <div
        ref="panel"
        class="drawer drawer--modal"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
      >
        <header class="adm-card__head">
          <h2 :id="titleId" class="adm-card__title">{{ title }}</h2>
          <button
            type="button"
            class="adm-icon-btn"
            :aria-label="closeLabel ?? t('adminShell.dialog.close')"
            @click="emit('close')"
          >
            <X :size="iconSizes.default" :stroke-width="ICON_STROKE" />
          </button>
        </header>
        <slot />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.drawer--inline {
  flex: none;
  align-self: flex-start;
  position: sticky;
  inset-block-start: 84px;
}
.drawer-scrim {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  justify-content: flex-end;
  background: rgba(43, 31, 30, 0.4);
}
.drawer--modal {
  inline-size: min(420px, 100%);
  block-size: 100%;
  overflow-y: auto;
  padding: var(--ag-space-5);
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e3);
  font-family: var(--ag-font-ui);
}
.drawer--modal:focus {
  outline: none;
}
</style>
