<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, type Component } from 'vue';
import { ChevronDown } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';

export interface MenuItem {
  id: string;
  label: string;
  icon?: Component;
  pressed?: boolean;
  disabled?: boolean;
  shortcut?: string;
}

withDefaults(
  defineProps<{
    label: string;
    items: readonly MenuItem[];
    /** Icon shown in the trigger. Without it the `text` is shown. */
    icon?: Component;
    text?: string;
    active?: boolean;
  }>(),
  { icon: undefined, text: undefined, active: false },
);
const emit = defineEmits<{ select: [id: string] }>();

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const menuId = useId();

function entries(): HTMLButtonElement[] {
  return root.value
    ? Array.from(
        root.value.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not([disabled])'),
      )
    : [];
}

function onOutside(event: Event) {
  if (root.value && !root.value.contains(event.target as Node)) close(false);
}

async function show() {
  open.value = true;
  document.addEventListener('pointerdown', onOutside);
  await nextTick();
  (entries().find((el) => el.getAttribute('aria-checked') === 'true') ?? entries()[0])?.focus();
}

function close(refocus: boolean) {
  open.value = false;
  document.removeEventListener('pointerdown', onOutside);
  if (refocus) trigger.value?.focus();
}

function toggle() {
  if (open.value) close(true);
  else void show();
}

function choose(id: string) {
  close(true);
  emit('select', id);
}

function onTriggerKey(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' && !open.value) {
    event.preventDefault();
    event.stopPropagation();
    void show();
  }
}

function onMenuKey(event: KeyboardEvent) {
  const list = entries();
  const index = list.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'ArrowDown') list[(index + 1) % list.length]?.focus();
  else if (event.key === 'ArrowUp') list[(index - 1 + list.length) % list.length]?.focus();
  else if (event.key === 'Home') list[0]?.focus();
  else if (event.key === 'End') list[list.length - 1]?.focus();
  else if (event.key === 'Escape' || event.key === 'Tab') {
    close(event.key === 'Escape');
    return;
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));
</script>

<template>
  <div ref="root" class="tb-menu">
    <button
      ref="trigger"
      class="tb-btn tb-menu__trigger"
      :class="{ 'is-pressed': active, 'tb-menu__trigger--text': !icon }"
      type="button"
      data-toolbar-item
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-controls="open ? menuId : undefined"
      :aria-label="label"
      :title="label"
      @mousedown.prevent
      @click="toggle"
      @keydown="onTriggerKey"
    >
      <component :is="icon" v-if="icon" :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span v-else class="tb-menu__text">{{ text }}</span>
      <ChevronDown :size="14" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      :id="menuId"
      class="tb-menu__panel"
      role="menu"
      :aria-label="label"
      @keydown="onMenuKey"
    >
      <button
        v-for="item in items"
        :key="item.id"
        class="tb-menu__item"
        type="button"
        :role="item.pressed === undefined ? 'menuitem' : 'menuitemradio'"
        :aria-checked="item.pressed"
        :disabled="item.disabled"
        tabindex="-1"
        @mousedown.prevent
        @click="choose(item.id)"
      >
        <component
          :is="item.icon"
          v-if="item.icon"
          :size="16"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <span class="tb-menu__label">{{ item.label }}</span>
        <kbd v-if="item.shortcut" class="tb-menu__kbd">{{ item.shortcut }}</kbd>
      </button>
    </div>
  </div>
</template>
