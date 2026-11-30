<script setup lang="ts">
import { ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ArticleDocument } from '@amigurumi/article-schema';
import type { Locale, MediaRef } from '@amigurumi/contracts';
import type { ReaderView } from '../model/readerView.ts';
import LivePreview from './LivePreview.vue';
import MetadataPanel from './MetadataPanel.vue';

export type SideTab = 'details' | 'preview';

defineProps<{
  article: ArticleDocument | null;
  issueCount: number;
  view: ReaderView;
  media: Record<string, MediaRef>;
  locale: Locale;
}>();
const tab = defineModel<SideTab>('tab', { default: 'details' });
const { t } = useI18n();
const id = useId();
const tabs: readonly SideTab[] = ['details', 'preview'];
const buttons = ref<HTMLButtonElement[]>([]);

function setButton(el: unknown, index: number) {
  if (el instanceof HTMLButtonElement) buttons.value[index] = el;
}

function onKey(event: KeyboardEvent, index: number) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : index + step;
  if (nextIndex === index && step === 0 && event.key !== 'Home' && event.key !== 'End') return;
  const next = tabs[(nextIndex + tabs.length) % tabs.length];
  if (!next) return;
  event.preventDefault();
  tab.value = next;
  buttons.value[tabs.indexOf(next)]?.focus();
}
</script>

<template>
  <aside class="ed-side" :aria-label="t('adminEditor.side.label')">
    <div class="ed-tabs" role="tablist" :aria-label="t('adminEditor.side.label')">
      <button
        v-for="(name, index) in tabs"
        :id="`${id}-${name}-tab`"
        :key="name"
        :ref="(el) => setButton(el, index)"
        class="ed-tabs__tab"
        :class="{ 'is-on': tab === name }"
        type="button"
        role="tab"
        :aria-selected="tab === name"
        :aria-controls="`${id}-${name}-panel`"
        :tabindex="tab === name ? 0 : -1"
        @click="tab = name"
        @keydown="onKey($event, index)"
      >
        {{ t(`adminEditor.side.${name}`) }}
      </button>
    </div>
    <div
      v-show="tab === 'details'"
      :id="`${id}-details-panel`"
      role="tabpanel"
      :aria-labelledby="`${id}-details-tab`"
    >
      <MetadataPanel />
    </div>
    <div
      v-if="tab === 'preview'"
      :id="`${id}-preview-panel`"
      role="tabpanel"
      :aria-labelledby="`${id}-preview-tab`"
    >
      <LivePreview
        :article="article"
        :issue-count="issueCount"
        :view="view"
        :media="media"
        :locale="locale"
      />
    </div>
  </aside>
</template>
