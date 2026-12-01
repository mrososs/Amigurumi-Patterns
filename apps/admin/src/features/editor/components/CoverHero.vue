<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Image, Trash2 } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgBadge, AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';
import { licenseTone } from '../model/license.ts';
import { deliveryUrl } from '../model/mediaMap.ts';

defineEmits<{ pick: [] }>();
const { t } = useI18n();
const { draft, registry, canEdit } = useEditorContext();

const media = computed(() =>
  draft.form.coverMediaId ? registry.refs.value[draft.form.coverMediaId] : undefined,
);
/** No licence on record = unknown, shown as such and never as confirmed. */
const license = computed(() =>
  draft.form.coverMediaId
    ? (registry.licenses.value[draft.form.coverMediaId] ?? 'unknown')
    : undefined,
);
const src = computed(() => deliveryUrl(media.value?.variants, 960));
/** The cover file cannot be read (deleted, 404): a labelled placeholder, never a broken image. */
const failed = ref(false);
watch(src, () => {
  failed.value = false;
});
const fileName = computed(() =>
  draft.form.coverMediaId ? registry.assets.value[draft.form.coverMediaId]?.fileName : undefined,
);
</script>

<template>
  <div class="ed-cover" :class="{ 'is-empty': !draft.form.coverMediaId }">
    <template v-if="draft.form.coverMediaId">
      <img v-if="src && !failed" class="ed-cover__img" :src="src" alt="" @error="failed = true" />
      <div v-else class="ed-cover__missing">{{ t('adminEditor.image.unavailable') }}</div>
      <div class="ed-cover__info">
        <AgBadge v-if="license" :tone="licenseTone(license)">
          {{ t(`adminEditor.license.${license}`) }}
        </AgBadge>
        <span v-if="fileName" class="ed-cover__file" dir="ltr">{{ fileName }}</span>
      </div>
      <div v-if="canEdit" class="ed-cover__actions">
        <AgButton size="sm" variant="secondary" @click="$emit('pick')">
          <Image :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
          {{ t('adminEditor.cover.replace') }}
        </AgButton>
        <button
          class="ed-icon-btn ed-icon-btn--solid"
          type="button"
          :aria-label="t('adminEditor.cover.remove')"
          @click="draft.form.coverMediaId = null"
        >
          <Trash2 :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
        </button>
      </div>
    </template>
    <button v-else-if="canEdit" class="ed-cover__add" type="button" @click="$emit('pick')">
      <Image :size="22" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span>{{ t('adminEditor.cover.add') }}</span>
      <span class="ed-hint">{{ t('adminEditor.cover.hint') }}</span>
    </button>
    <p v-else class="ed-hint">{{ t('adminEditor.cover.none') }}</p>
  </div>
</template>
