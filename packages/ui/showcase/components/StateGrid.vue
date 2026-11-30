<script setup lang="ts">
import type { DemoState } from '../demoState.ts';
import { t } from '../i18n.ts';

/** Lays out one component in each state with a caption. The slot receives the state name. */
defineProps<{ states: readonly DemoState[] }>();
</script>

<template>
  <div class="sc-states">
    <figure v-for="state in states" :key="state" class="sc-states__item">
      <div class="sc-states__cell"><slot :state="state" /></div>
      <figcaption>{{ t(`state_${state}`) }}</figcaption>
    </figure>
  </div>
</template>
