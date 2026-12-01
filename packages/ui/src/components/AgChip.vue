<script setup lang="ts">
withDefaults(
  defineProps<{
    selected?: boolean;
    as?: 'button' | 'span';
    /** `ink` is the filter chip of the design boards; `soft` is the tinted variant. */
    tone?: 'ink' | 'soft';
    disabled?: boolean;
  }>(),
  { selected: false, as: 'button', tone: 'ink', disabled: false },
);
</script>

<template>
  <component
    :is="as"
    class="ag-chip"
    :class="[{ 'is-selected': selected }, tone === 'soft' ? 'ag-chip--soft' : null]"
    :type="as === 'button' ? 'button' : undefined"
    :disabled="as === 'button' ? disabled : undefined"
    :aria-pressed="as === 'button' ? selected : undefined"
  >
    <slot />
  </component>
</template>
