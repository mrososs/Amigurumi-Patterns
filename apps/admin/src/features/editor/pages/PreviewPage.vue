<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { ArrowLeft, Pencil } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { isApiClientError, useApiClient, type ApiClientError } from '@amigurumi/api-client';
import { safeParseArticle, type ArticleDocument } from '@amigurumi/article-schema';
import type { AdminPattern } from '@amigurumi/contracts';
import { AgButton, AgSkeleton, StatePanel } from '@amigurumi/ui';
import PhoneFrame from '../components/PhoneFrame.vue';
import PreviewControls from '../components/PreviewControls.vue';
import PrototypeNote from '../components/PrototypeNote.vue';
import ReaderPreview from '../components/ReaderPreview.vue';
import SegmentedControl from '../components/SegmentedControl.vue';
import { usePreviewSettings } from '../composables/usePreviewSettings.ts';
import { useTaxonomy } from '../composables/useTaxonomy.ts';
import { DEFAULT_DEVICE, DEVICES } from '../model/previewTheme.ts';
import { withAdminUrls } from '../model/mediaMap.ts';
import { readerViewFromPattern } from '../model/readerView.ts';
import { useAdminPreferencesStore } from '../../../stores/preferences.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import '../editor.css';

const { t } = useI18n();
const route = useRoute();
const client = useApiClient();
const session = useAdminSessionStore();
const preferences = useAdminPreferencesStore();

const id = computed(() => String(route.params.id ?? ''));
const pattern = ref<AdminPattern | null>(null);
const error = ref<ApiClientError | null>(null);
const loading = ref(true);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    pattern.value = await client.call('adminGetPattern', { params: { id: id.value } });
  } catch (caught) {
    error.value = isApiClientError(caught) ? caught : null;
    pattern.value = null;
  } finally {
    loading.value = false;
  }
}
watch(id, () => void load(), { immediate: true });

const { categories } = useTaxonomy();
const categoryName = computed(
  () =>
    categories.value.find((c) => c.id === pattern.value?.categoryId)?.name[
      pattern.value?.locale ?? 'en'
    ] ?? '',
);

/** Stored articles are re-validated on read; an invalid one is "unavailable", never partially rendered. */
const article = computed<ArticleDocument | null>(() => {
  if (!pattern.value) return null;
  const result = safeParseArticle(pattern.value.article);
  return result.success ? result.data : null;
});

const patternLocale = computed(() => pattern.value?.locale ?? preferences.locale);
const preview = usePreviewSettings(patternLocale);
/** Media URLs are API URLs: draft media is readable through the admin origin only (`adminMediaUrl`). */
const media = computed(() => withAdminUrls(pattern.value?.media ?? {}));
const view = computed(() => {
  if (!pattern.value) return null;
  const base = readerViewFromPattern(pattern.value, categoryName.value);
  const cover = base.cover ? (withAdminUrls({ cover: base.cover }).cover ?? null) : null;
  return { ...base, cover };
});

// ── device frame, scaled to fit the window height ─────────────────────
const deviceId = ref(DEFAULT_DEVICE.id);
const device = computed(() => DEVICES.find((d) => d.id === deviceId.value) ?? DEFAULT_DEVICE);
const viewportHeight = ref(typeof window === 'undefined' ? 900 : window.innerHeight);
const onResize = () => {
  viewportHeight.value = window.innerHeight;
};
onMounted(() => window.addEventListener('resize', onResize));
onBeforeUnmount(() => window.removeEventListener('resize', onResize));

const scale = computed(() =>
  Math.max(0.5, Math.min(1, (viewportHeight.value - 260) / (device.value.height + 20))),
);
const outer = computed(() => ({
  inlineSize: `${Math.round((device.value.width + 20) * scale.value)}px`,
  blockSize: `${Math.round((device.value.height + 20) * scale.value)}px`,
}));
const inner = computed(() => ({
  inlineSize: `${device.value.width + 20}px`,
  transform: `scale(${scale.value})`,
  transformOrigin: 'top left',
}));

const deviceOptions = DEVICES.map((d) => ({ value: d.id, label: `${d.width}×${d.height}` }));
</script>

<template>
  <div v-if="loading" class="ed-loading" role="status" :aria-label="t('state.loading')">
    <AgSkeleton style="block-size: 48px" />
    <AgSkeleton style="block-size: 520px" />
  </div>

  <StatePanel
    v-else-if="!pattern"
    :title="error?.code === 'not_found' ? t('adminEditor.page.notFound') : t('state.errorTitle')"
    :body="error ? t(error.messageKey) : t('state.errorBody')"
  >
    <AgButton v-if="error?.code !== 'not_found'" variant="secondary" @click="load">
      {{ t('actions.retry') }}
    </AgButton>
    <RouterLink to="/patterns" class="ag-btn ag-btn--secondary ag-btn--md">
      {{ t('adminEditor.header.back') }}
    </RouterLink>
  </StatePanel>

  <section v-else class="pv-page" :aria-label="t('adminEditor.previewPage.title')">
    <div class="pv-head">
      <div>
        <h2>{{ t('adminEditor.previewPage.title') }}</h2>
        <p>{{ t('adminEditor.previewPage.subtitle') }}</p>
      </div>
      <div class="ed-header__actions">
        <RouterLink
          v-if="session.canEdit"
          :to="`/patterns/${pattern.id}/edit`"
          class="ag-btn ag-btn--secondary ag-btn--md"
        >
          <Pencil :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminEditor.previewPage.backToEditor') }}
        </RouterLink>
        <RouterLink v-else to="/patterns" class="ag-btn ag-btn--secondary ag-btn--md">
          <ArrowLeft :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminEditor.header.back') }}
        </RouterLink>
      </div>
    </div>

    <div class="pv-controls">
      <PreviewControls
        v-model:theme="preview.theme.value"
        v-model:locale="preview.locale.value"
        v-model:font-size="preview.fontSize.value"
      />
      <SegmentedControl
        v-model="deviceId"
        :label="t('adminEditor.previewPage.device')"
        :options="deviceOptions"
      />
    </div>

    <div class="pv-stage" dir="ltr">
      <div :style="outer">
        <div :style="inner">
          <PhoneFrame
            :label="t('adminEditor.preview.frameLabel')"
            :width="device.width"
            :height="device.height"
          >
            <div
              class="ed-live__scroll"
              tabindex="0"
              :aria-label="t('adminEditor.preview.scrollLabel')"
            >
              <StatePanel
                v-if="!article"
                :title="t('adminEditor.previewPage.unavailable')"
                :body="t('adminEditor.previewPage.unavailableBody')"
              />
              <ReaderPreview
                v-else-if="view"
                :article="article"
                :view="view"
                :media="media"
                :settings="preview.settings.value"
                id-prefix="preview-"
              />
            </div>
          </PhoneFrame>
        </div>
      </div>
    </div>
    <p class="pv-device-label">
      {{ t('adminEditor.previewPage.deviceNote', { w: device.width, h: device.height }) }}
    </p>
    <PrototypeNote :text="t('adminEditor.prototype.preview')" />
  </section>
</template>
