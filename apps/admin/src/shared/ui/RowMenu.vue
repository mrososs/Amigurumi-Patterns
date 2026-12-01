<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Ellipsis } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

defineProps<{ label: string }>();

const open = ref(false);
const trigger = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const position = ref<Record<string, string>>({});

function items(): HTMLElement[] {
  return panel.value ? [...panel.value.querySelectorAll<HTMLElement>('[role="menuitem"]')] : [];
}

/** Fixed positioning escapes the table's scroll box, so the menu is never clipped by the last row. */
function place() {
  const rect = trigger.value?.getBoundingClientRect();
  if (!rect) return;
  const rtl = document.documentElement.dir === 'rtl';
  position.value = {
    top: `${rect.bottom + 2}px`,
    ...(rtl ? { left: `${rect.left}px` } : { right: `${window.innerWidth - rect.right}px` }),
  };
}

async function toggle() {
  open.value = !open.value;
  if (open.value) {
    place();
    await nextTick();
    items()[0]?.focus();
  }
}

function close(restoreFocus: boolean) {
  open.value = false;
  if (restoreFocus) trigger.value?.focus();
}

function onPanelKeydown(event: KeyboardEvent) {
  const list = items();
  const index = list.indexOf(document.activeElement as HTMLElement);
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    list[(index + 1) % list.length]?.focus();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    list[(index - 1 + list.length) % list.length]?.focus();
  } else if (event.key === 'Escape') {
    event.stopPropagation();
    close(true);
  } else if (event.key === 'Tab') {
    close(false);
  }
}

function onPointer(event: Event) {
  const target = event.target;
  if (!open.value || !(target instanceof Node)) return;
  if (panel.value?.contains(target) || trigger.value?.contains(target)) return;
  close(false);
}

function onViewportChange() {
  if (open.value) close(false);
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointer);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointer);
  window.removeEventListener('resize', onViewportChange);
  window.removeEventListener('scroll', onViewportChange, true);
});
</script>

<template>
  <span class="rowmenu">
    <button
      ref="trigger"
      type="button"
      class="adm-icon-btn"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="label"
      @click="toggle"
    >
      <Ellipsis :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="panel"
        class="rowmenu__panel"
        role="menu"
        :aria-label="label"
        :style="position"
        @keydown="onPanelKeydown"
        @click="close(false)"
      >
        <slot />
      </div>
    </Teleport>
  </span>
</template>

<style scoped>
.rowmenu {
  display: inline-block;
}
.rowmenu__panel {
  position: fixed;
  z-index: 40;
  inline-size: 200px;
  padding: 6px;
  border: 1px solid var(--ag-line2);
  border-radius: 14px;
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e2);
  font-family: var(--ag-font-ui);
  text-align: start;
}
</style>
