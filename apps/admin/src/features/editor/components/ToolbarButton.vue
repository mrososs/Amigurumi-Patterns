<script setup lang="ts">
import type { Component } from 'vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';

withDefaults(
  defineProps<{
    label: string;
    icon: Component;
    /** Pressed state for toggles; leave undefined for plain actions. */
    pressed?: boolean;
    disabled?: boolean;
    shortcut?: string;
  }>(),
  { pressed: undefined, disabled: false, shortcut: undefined },
);
defineEmits<{ activate: [] }>();
</script>

<template>
  <button
    class="tb-btn"
    :class="{ 'is-pressed': pressed }"
    type="button"
    data-toolbar-item
    :aria-label="label"
    :aria-pressed="pressed"
    :aria-keyshortcuts="shortcut"
    :title="shortcut ? `${label} (${shortcut})` : label"
    :disabled="disabled"
    @mousedown.prevent
    @click="$emit('activate')"
  >
    <component :is="icon" :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
  </button>
</template>
