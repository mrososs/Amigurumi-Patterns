<script setup lang="ts">
import { Search } from '@lucide/vue';
import { AgInput } from '../../src/index.ts';
import { state } from '../state.ts';
import { t } from '../i18n.ts';
</script>

<template>
  <div class="sc-search">
    <AgInput
      v-model="state.query"
      :label="t('searchLabel')"
      type="search"
      :placeholder="t('searchPlaceholder')"
    >
      <template #leading><Search :size="18" :stroke-width="1.75" aria-hidden="true" /></template>
    </AgInput>
  </div>
</template>
