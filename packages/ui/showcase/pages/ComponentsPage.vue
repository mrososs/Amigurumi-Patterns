<script setup lang="ts">
import { t, type StringKey } from '../i18n.ts';
import ButtonsDemo from '../demos/ButtonsDemo.vue';
import ChipsBadgesDemo from '../demos/ChipsBadgesDemo.vue';
import FeedbackDemo from '../demos/FeedbackDemo.vue';
import FormsDemo from '../demos/FormsDemo.vue';
import MediaDemo from '../demos/MediaDemo.vue';

const JUMPS: { id: string; label: StringKey }[] = [
  { id: 'comp-buttons', label: 'buttons' },
  { id: 'comp-chips', label: 'chipsBadges' },
  { id: 'comp-forms', label: 'forms' },
  { id: 'comp-media', label: 'media' },
  { id: 'comp-feedback', label: 'feedback' },
];
</script>

<template>
  <div class="sc-page">
    <nav class="sc-jumps" :aria-label="t('onThisPage')">
      <a v-for="jump in JUMPS" :key="jump.id" :href="`#/components/${jump.id}`" class="sc-jump">{{
        t(jump.label)
      }}</a>
    </nav>
    <ButtonsDemo />
    <ChipsBadgesDemo />
    <FormsDemo />
    <MediaDemo />
    <FeedbackDemo />
  </div>
</template>
