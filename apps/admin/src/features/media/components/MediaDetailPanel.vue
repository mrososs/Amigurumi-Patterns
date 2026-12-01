<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Trash2 } from '@lucide/vue';
import type { MediaAsset } from '@amigurumi/contracts';
import { AgButton, PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { altFor, variantSrcset, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { formatBytes, metaFromAsset, type MediaMeta, type MetaErrors } from '../model.ts';
import LicenceBadge from './LicenceBadge.vue';
import MediaMetaForm from './MediaMetaForm.vue';

const props = defineProps<{
  asset: MediaAsset;
  canEdit: boolean;
  saving: boolean;
  errors: MetaErrors;
  formError: string | null;
}>();
const emit = defineEmits<{ save: [meta: MediaMeta]; delete: [] }>();

const { t } = useI18n();
const fmt = useFormat();

const meta = ref<MediaMeta>(metaFromAsset(props.asset));
// A refetch after saving replaces the asset: reset the form to what the server now holds.
watch(
  () => props.asset,
  (asset) => {
    meta.value = metaFromAsset(asset);
  },
);
</script>

<template>
  <div class="adm-stack">
    <div class="panel__photo">
      <PhotoImage
        :src="variantUrl(asset.variants, 960)"
        :srcset="variantSrcset(asset.variants)"
        sizes="340px"
        :alt="altFor(asset.altText, fmt.locale.value, asset.fileName)"
        :ratio="`${asset.width} / ${asset.height}`"
      />
    </div>
    <div>
      <div class="panel__name" dir="ltr">{{ asset.fileName }}</div>
      <LicenceBadge :status="asset.license.status" />
    </div>

    <p v-if="!canEdit" class="adm-banner adm-banner--info" role="note">
      {{ t('adminMedia.detail.readOnly') }}
    </p>

    <form class="adm-stack" novalidate @submit.prevent="emit('save', meta)">
      <MediaMetaForm v-model="meta" :errors="errors" :disabled="!canEdit" />
      <p v-if="formError" class="adm-error" role="alert">{{ formError }}</p>
      <AgButton v-if="canEdit" type="submit" class="adm-btn" :loading="saving">
        {{ t('adminMedia.detail.save') }}
      </AgButton>
    </form>

    <dl class="facts">
      <div>
        <dt>{{ t('adminMedia.detail.dimensions') }}</dt>
        <dd dir="ltr">{{ asset.width }} × {{ asset.height }} px</dd>
      </div>
      <div>
        <dt>{{ t('adminMedia.detail.fileSize') }}</dt>
        <dd dir="ltr">{{ formatBytes(asset.bytes) }}</dd>
      </div>
      <div>
        <dt>{{ t('adminMedia.detail.type') }}</dt>
        <dd dir="ltr">{{ asset.mimeType.replace('image/', '').toUpperCase() }}</dd>
      </div>
      <div>
        <dt>{{ t('adminMedia.detail.usedIn') }}</dt>
        <dd>
          {{
            t(
              'adminMedia.detail.usedInValue',
              { n: fmt.number(asset.usageCount) },
              asset.usageCount,
            )
          }}
        </dd>
      </div>
      <div>
        <dt>{{ t('adminMedia.detail.uploaded') }}</dt>
        <dd>{{ fmt.date(asset.createdAt) }}</dd>
      </div>
    </dl>

    <AgButton v-if="canEdit" variant="secondary" class="adm-btn danger" @click="emit('delete')">
      <Trash2 :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ t('adminMedia.detail.delete') }}
    </AgButton>
  </div>
</template>

<style scoped>
.panel__photo {
  border-radius: 14px;
  overflow: hidden;
  max-block-size: 260px;
}
.panel__name {
  margin-block-end: 6px;
  font-size: 14px;
  font-weight: 800;
  word-break: break-all;
}
.facts {
  display: grid;
  gap: 8px;
  margin: 0;
  font-size: 13px;
}
.facts > div {
  display: flex;
  justify-content: space-between;
  gap: var(--ag-space-3);
}
.facts dt {
  color: var(--ag-mut);
}
.facts dd {
  margin: 0;
  font-weight: 700;
  text-align: end;
}
.danger {
  color: var(--ag-error);
}
</style>
