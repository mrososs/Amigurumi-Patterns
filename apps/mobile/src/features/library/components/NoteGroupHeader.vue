<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgBadge, AgSkeleton, PhotoImage } from '@amigurumi/ui';
import { imageSource } from '../../reader/lib/media.ts';
import type { LookupEntry } from '../lib/patternLookup.ts';

/**
 * Heading of one pattern's notes in "My notes". The notes list carries only a pattern id, so the title is looked up
 * lazily: it can be loading, ready, unavailable (the pattern was unpublished or removed) or failed (retry).
 */
const props = defineProps<{ entry: LookupEntry | undefined; countLabel: string }>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useI18n();

const pattern = computed(() => (props.entry?.state === 'ready' ? props.entry.pattern : null));
const cover = computed(() =>
  pattern.value ? imageSource(pattern.value.cover, pattern.value.locale, '', 480) : null,
);
</script>

<template>
  <header class="ag-mn-head">
    <span class="ag-mn-head__thumb">
      <PhotoImage :src="cover?.src" :alt="pattern?.title ?? ''" ratio="1 / 1" />
    </span>
    <div class="ag-mn-head__text">
      <h2 v-if="pattern" class="ag-mn-head__title" :lang="pattern.locale" dir="auto">
        {{ pattern.title }}
      </h2>
      <h2 v-else-if="entry?.state === 'unavailable'" class="ag-mn-head__title is-muted">
        {{ t('library.notes.unavailablePattern') }}
      </h2>
      <template v-else-if="entry?.state === 'failed'">
        <h2 class="ag-mn-head__title is-muted">{{ t('library.notes.titleFailed') }}</h2>
        <button type="button" class="ag-mn-head__retry" @click="emit('retry')">
          {{ t('library.notes.titleRetry') }}
        </button>
      </template>
      <AgSkeleton v-else-if="entry?.state === 'loading'" width="60%" height="16px" />
      <h2 v-else class="ag-mn-head__title is-muted">{{ t('library.notes.unknownPattern') }}</h2>
    </div>
    <AgBadge>{{ countLabel }}</AgBadge>
  </header>
</template>

<style scoped>
.ag-mn-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-block-end: 8px;
}
.ag-mn-head__thumb {
  flex: none;
  inline-size: 36px;
  border-radius: 10px;
  overflow: hidden;
}
.ag-mn-head__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  min-inline-size: 0;
}
.ag-mn-head__title {
  margin: 0;
  font-family: var(--ag-font-ui);
  font-size: 14.5px;
  font-weight: 800;
  color: var(--ag-ink);
}
.ag-mn-head__title.is-muted {
  color: var(--ag-mut);
  font-weight: 700;
}
.ag-mn-head__retry {
  min-block-size: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font-family: var(--ag-font-ui);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.ag-mn-head__retry:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
