<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgBadge, AgButton } from '@amigurumi/ui';
import UploadDialog from '../../media/components/UploadDialog.vue';
import { useMediaUpload } from '../../media/composables/useMediaUpload.ts';
import type { LicenseStatus, Locale, MediaAsset } from '@amigurumi/contracts';
import {
  useMediaCatalog,
  type MediaQuery,
  type MediaRegistry,
} from '../composables/useMediaCatalog.ts';
import { useApiClient } from '@amigurumi/api-client';
import { debounce } from '../composables/debounce.ts';
import { licenseTone } from '../model/license.ts';
import { deliveryUrl } from '../model/mediaMap.ts';
import EditorDialog from './EditorDialog.vue';
import PrototypeNote from './PrototypeNote.vue';

const props = defineProps<{
  open: boolean;
  /** `cover` picks and closes; `image` asks for alt text and caption next. */
  mode: 'cover' | 'image';
  locale: Locale;
  registry: MediaRegistry;
}>();
const emit = defineEmits<{
  close: [];
  cover: [asset: MediaAsset];
  image: [payload: { asset: MediaAsset; alt: string; caption: string }];
}>();

const { t } = useI18n();
const catalog = useMediaCatalog(useApiClient(), props.registry);
/** "Upload new image" reuses the media library's three-step upload flow. */
const upload = useMediaUpload();
const uploadOpen = ref(false);
/** Thumbnails whose file cannot be read: a labelled placeholder instead of a broken image. */
const brokenThumbs = reactive(new Set<string>());

const query = reactive<MediaQuery>({ search: '', license: '' });
const chosen = ref<MediaAsset | null>(null);
const alt = ref('');
const caption = ref('');
const altTouched = ref(false);
const altInput = ref<HTMLInputElement | null>(null);

const reload = debounce(() => void catalog.load(query, true), 250);
watch(
  () => props.open,
  (open) => {
    if (!open) return;
    chosen.value = null;
    altTouched.value = false;
    void catalog.load(query, true);
  },
  { immediate: true },
);
watch(() => [query.search, query.license], reload);

const altMissing = computed(() => alt.value.trim() === '');

function thumb(asset: MediaAsset): string | undefined {
  return deliveryUrl(asset.variants, 0) ?? undefined;
}

function startUpload() {
  upload.reset();
  uploadOpen.value = true;
}

/** The upload dialog closed: a finished upload is registered and picked like any library photo. */
function onUploadClosed() {
  uploadOpen.value = false;
  const uploaded = upload.step.value === 'done' ? upload.asset.value : null;
  if (uploaded) props.registry.register([uploaded]);
  void catalog.load(query, true);
  if (uploaded) pick(uploaded);
}

function suggestedAlt(asset: MediaAsset): string {
  return asset.altText[props.locale] ?? asset.altText.en ?? asset.altText.ar ?? '';
}

function pick(asset: MediaAsset) {
  if (asset.license.status === 'blocked') return;
  if (props.mode === 'cover') {
    emit('cover', asset);
    return;
  }
  chosen.value = asset;
  alt.value = suggestedAlt(asset);
  caption.value = '';
  altTouched.value = false;
  void nextTick(() => altInput.value?.focus());
}

function insert() {
  altTouched.value = true;
  if (!chosen.value || altMissing.value) return;
  emit('image', { asset: chosen.value, alt: alt.value.trim(), caption: caption.value.trim() });
}

const licenseOptions: readonly LicenseStatus[] = [
  'confirmed',
  'pending-confirmation',
  'licence-check',
  'blocked',
];
</script>

<template>
  <EditorDialog
    :open="open"
    :title="
      mode === 'cover' ? t('adminEditor.picker.titleCover') : t('adminEditor.picker.titleImage')
    "
    :width="760"
    @close="emit('close')"
  >
    <template v-if="!chosen">
      <div class="ed-picker__filters">
        <input
          v-model="query.search"
          class="ed-input"
          type="search"
          :placeholder="t('adminEditor.picker.search')"
          :aria-label="t('adminEditor.picker.search')"
          data-autofocus
        />
        <AgButton variant="secondary" class="ed-picker__upload" @click="startUpload">
          {{ t('adminEditor.picker.upload') }}
        </AgButton>
        <select
          v-model="query.license"
          class="ed-input"
          :aria-label="t('adminEditor.picker.licenseFilter')"
        >
          <option value="">{{ t('adminEditor.picker.allLicenses') }}</option>
          <option v-for="status in licenseOptions" :key="status" :value="status">
            {{ t(`adminEditor.license.${status}`) }}
          </option>
        </select>
      </div>

      <p v-if="catalog.failed.value" class="ed-error" role="alert">
        {{ t('adminEditor.picker.failed') }}
        <AgButton size="sm" variant="secondary" @click="catalog.load(query, true)">
          {{ t('actions.retry') }}
        </AgButton>
      </p>
      <p v-else-if="!catalog.loading.value && catalog.items.value.length === 0" class="ed-hint">
        {{ t('adminEditor.picker.empty') }}
      </p>

      <ul class="ed-picker__grid" :aria-busy="catalog.loading.value">
        <li v-for="asset in catalog.items.value" :key="asset.id">
          <button
            class="ed-picker__item"
            type="button"
            :disabled="asset.license.status === 'blocked'"
            :aria-label="`${asset.fileName}, ${t(`adminEditor.license.${asset.license.status}`)}`"
            @click="pick(asset)"
          >
            <img
              v-if="thumb(asset) && !brokenThumbs.has(asset.id)"
              :src="thumb(asset)"
              alt=""
              loading="lazy"
              @error="brokenThumbs.add(asset.id)"
            />
            <span v-else class="ed-picker__noimg">{{ t('adminEditor.image.unavailable') }}</span>
            <span class="ed-picker__badge">
              <AgBadge :tone="licenseTone(asset.license.status)">
                {{ t(`adminEditor.license.${asset.license.status}`) }}
              </AgBadge>
            </span>
            <span class="ed-picker__name">{{ asset.fileName }}</span>
            <span v-if="asset.license.status === 'blocked'" class="ed-picker__why">
              {{ t('adminEditor.picker.blockedHint') }}
            </span>
          </button>
        </li>
      </ul>

      <div v-if="catalog.hasMore.value" class="ed-picker__more">
        <AgButton
          variant="secondary"
          :loading="catalog.loading.value"
          @click="catalog.load(query, false)"
        >
          {{ t('adminEditor.picker.loadMore') }}
        </AgButton>
      </div>
    </template>

    <form v-else class="ed-form" novalidate @submit.prevent="insert">
      <div class="ed-picker__chosen">
        <img v-if="thumb(chosen)" :src="thumb(chosen)" alt="" />
        <div>
          <strong>{{ chosen.fileName }}</strong>
          <AgBadge :tone="licenseTone(chosen.license.status)">
            {{ t(`adminEditor.license.${chosen.license.status}`) }}
          </AgBadge>
          <p v-if="chosen.license.status !== 'confirmed'" class="ed-warn">
            {{ t('adminEditor.picker.licenseWarning') }}
          </p>
        </div>
      </div>
      <label class="ed-field">
        <span class="ed-field__label">{{ t('adminEditor.image.alt') }}</span>
        <input
          ref="altInput"
          v-model="alt"
          class="ed-input"
          type="text"
          maxlength="300"
          :aria-invalid="altTouched && altMissing"
          :placeholder="t('adminEditor.image.altPlaceholder')"
        />
      </label>
      <p v-if="altTouched && altMissing" class="ed-error" role="alert">
        {{ t('adminEditor.image.altRequired') }}
      </p>
      <label class="ed-field">
        <span class="ed-field__label">{{ t('adminEditor.image.caption') }}</span>
        <input v-model="caption" class="ed-input" type="text" maxlength="300" />
      </label>
      <div class="ed-dialog__actions">
        <AgButton variant="ghost" @click="chosen = null">{{ t('actions.back') }}</AgButton>
        <span class="ed-dialog__spacer" />
        <AgButton type="submit">{{ t('adminEditor.picker.insert') }}</AgButton>
      </div>
    </form>

    <UploadDialog :open="uploadOpen" :flow="upload" @close="onUploadClosed" />

    <template v-if="!chosen && upload.prototype" #footer>
      <PrototypeNote :text="t('adminEditor.prototype.media')" />
    </template>
  </EditorDialog>
</template>
