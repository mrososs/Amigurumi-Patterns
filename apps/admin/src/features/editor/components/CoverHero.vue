<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Image, Trash2 } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { AgBadge, AgButton } from '@amigurumi/ui';
import { useEditorContext } from '../composables/context.ts';
import { licenseTone } from '../model/license.ts';

defineEmits<{ pick: [] }>();
const { t } = useI18n();
const { draft, registry, canEdit } = useEditorContext();

const media = computed(() =>
  draft.form.coverMediaId ? registry.refs.value[draft.form.coverMediaId] : undefined,
);
const license = computed(() =>
  draft.form.coverMediaId ? registry.licenses.value[draft.form.coverMediaId] : undefined,
);
const src = computed(() => {
  const variants = [...(media.value?.variants ?? [])].sort((a, b) => a.width - b.width);
  return (variants.find((v) => v.width >= 960) ?? variants[variants.length - 1])?.url;
});
const fileName = computed(() =>
  draft.form.coverMediaId ? registry.assets.value[draft.form.coverMediaId]?.fileName : undefined,
);
</script>

<template>
  <div class="ed-cover" :class="{ 'is-empty': !draft.form.coverMediaId }">
    <template v-if="draft.form.coverMediaId">
      <img v-if="src" class="ed-cover__img" :src="src" alt="" />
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
