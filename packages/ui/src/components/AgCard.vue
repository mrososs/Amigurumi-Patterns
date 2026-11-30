<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    /** Use `a` or `button` for interactive cards so they are focusable and announced correctly. */
    as?: 'div' | 'article' | 'section' | 'a' | 'button';
    padding?: 'none' | 'sm' | 'md' | 'lg';
    raised?: boolean;
    selected?: boolean;
  }>(),
  { as: 'div', padding: 'md', raised: false, selected: false },
);

const interactive = computed(() => props.as === 'a' || props.as === 'button');
</script>

<template>
  <component
    :is="as"
    class="ag-card"
    :class="[
      padding === 'none' ? null : `ag-card--pad-${padding}`,
      { 'ag-card--raised': raised, 'ag-card--interactive': interactive, 'is-selected': selected },
    ]"
    :type="as === 'button' ? 'button' : undefined"
    :aria-pressed="as === 'button' ? selected : undefined"
    :aria-current="as === 'a' && selected ? 'true' : undefined"
  >
    <slot />
  </component>
</template>
