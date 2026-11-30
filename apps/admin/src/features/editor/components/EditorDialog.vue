<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    /** `alertdialog` for confirmations that interrupt the user. */
    role?: 'dialog' | 'alertdialog';
    width?: number;
    /** Escape and the backdrop do not close it. */
    persistent?: boolean;
  }>(),
  { role: 'dialog', width: 520, persistent: false },
);
const emit = defineEmits<{ close: [] }>();

const panel = ref<HTMLElement | null>(null);
const titleId = useId();
let opener: HTMLElement | null = null;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusable(): HTMLElement[] {
  return panel.value ? Array.from(panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.persistent) {
    event.stopPropagation();
    emit('close');
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusable();
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      await nextTick();
      const preferred = panel.value?.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? focusable()[0] ?? panel.value)?.focus();
    } else {
      opener?.focus();
      opener = null;
    }
  },
  { immediate: true, flush: 'post' },
);

onBeforeUnmount(() => opener?.focus());
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="ed-dialog__scrim" @mousedown.self="!persistent && emit('close')">
      <div
        ref="panel"
        class="ed-dialog"
        :role="role"
        aria-modal="true"
        :aria-labelledby="titleId"
        :style="{ maxInlineSize: `${width}px` }"
        tabindex="-1"
        @keydown="onKeydown"
      >
        <h2 :id="titleId" class="ed-dialog__title">{{ title }}</h2>
        <div class="ed-dialog__body"><slot /></div>
        <div v-if="$slots.footer" class="ed-dialog__footer"><slot name="footer" /></div>
      </div>
    </div>
  </Teleport>
</template>
