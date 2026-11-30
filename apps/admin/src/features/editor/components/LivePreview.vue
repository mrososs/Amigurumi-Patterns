<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { TriangleAlert } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import type { ArticleDocument } from '@amigurumi/article-schema';
import type { Locale, MediaRef } from '@amigurumi/contracts';
import { usePreviewSettings } from '../composables/usePreviewSettings.ts';
import type { ReaderView } from '../model/readerView.ts';
import PhoneFrame from './PhoneFrame.vue';
import PreviewControls from './PreviewControls.vue';
import ReaderPreview from './ReaderPreview.vue';

const props = defineProps<{
  /** Last valid document (never a partial one). */
  article: ArticleDocument | null;
  /** Number of problems in the current draft; above zero the banner says the preview is not current. */
  issueCount: number;
  view: ReaderView;
  media: Record<string, MediaRef>;
  locale: Locale;
}>();
const { t } = useI18n();

const preview = usePreviewSettings(toRef(props, 'locale'));
</script>

<template>
  <section class="ed-live" :aria-label="t('adminEditor.preview.title')">
    <PreviewControls
      v-model:theme="preview.theme.value"
      v-model:locale="preview.locale.value"
      v-model:font-size="preview.fontSize.value"
    />
    <div
      v-if="issueCount > 0"
      class="ed-live__banner"
      :class="{ 'is-empty': article === null }"
      role="status"
    >
      <TriangleAlert :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span>{{
        article
          ? t('adminEditor.preview.stale', { n: issueCount })
          : t('adminEditor.preview.invalidEmpty')
      }}</span>
    </div>
    <PhoneFrame :label="t('adminEditor.preview.frameLabel')" :width="390" :height="780">
      <div class="ed-live__scroll" tabindex="0" :aria-label="t('adminEditor.preview.scrollLabel')">
        <ReaderPreview
          :article="article"
          :view="view"
          :media="media"
          :settings="preview.settings.value"
        />
      </div>
    </PhoneFrame>
    <p class="ed-hint ed-live__note">{{ t('adminEditor.preview.sameRenderer') }}</p>
  </section>
</template>
