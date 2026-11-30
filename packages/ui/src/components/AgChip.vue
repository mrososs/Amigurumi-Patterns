<script setup lang="ts">
withDefaults(defineProps<{ selected?: boolean; as?: 'button' | 'span' }>(), {
  selected: false,
  as: 'button',
});
</script>

<template>
  <component
    :is="as"
    class="ag-chip"
    :class="{ 'is-selected': selected }"
    :type="as === 'button' ? 'button' : undefined"
    :aria-pressed="as === 'button' ? selected : undefined"
  >
    <slot />
  </component>
</template>
