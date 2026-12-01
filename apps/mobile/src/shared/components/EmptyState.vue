<script setup lang="ts">
import type { Component } from 'vue';
import { StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

/** Nothing to show yet: an icon, a short title, one helpful sentence and (via the slot) a next step. */
withDefaults(defineProps<{ title: string; body?: string; icon?: Component }>(), {
  body: undefined,
  icon: undefined,
});
</script>

<template>
  <StatePanel :title="title" :body="body" data-testid="empty-state">
    <template v-if="icon" #icon>
      <component :is="icon" :size="iconSizes.large" :stroke-width="ICON_STROKE" />
    </template>
    <slot />
  </StatePanel>
</template>
