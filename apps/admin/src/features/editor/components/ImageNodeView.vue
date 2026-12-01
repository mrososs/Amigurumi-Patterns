<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import { useI18n } from 'vue-i18n';
import { Trash2 } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import type { MediaRef } from '@amigurumi/contracts';
import { deliveryUrl } from '../model/mediaMap.ts';

// Tiptap supplies the prop definitions at runtime (nodeViewProps), so the type-based form does not apply here.
// eslint-disable-next-line vue/define-props-declaration
const props = defineProps(nodeViewProps);
const { t } = useI18n();

const media = computed<MediaRef | undefined>(() => {
  const getMedia = props.extension.options.getMedia as
    ((id: string) => MediaRef | undefined) | undefined;
  const id: unknown = props.node.attrs.mediaId;
  return typeof id === 'string' && getMedia ? getMedia(id) : undefined;
});

/** Draft media is only readable through the admin origin, so the URL is mapped by `adminMediaUrl`. */
const src = computed(() => deliveryUrl(media.value?.variants, 480));
/** The file is gone (deleted, 404) or cannot be read: a labelled placeholder, never a broken image. */
const failed = ref(false);
watch(src, () => {
  failed.value = false;
});

const alt = computed(() => String(props.node.attrs.alt ?? ''));
const caption = computed(() => String(props.node.attrs.caption ?? ''));
const altMissing = computed(() => alt.value.trim().length === 0);

function setAttr(name: 'alt' | 'caption', event: Event) {
  if (event.target instanceof HTMLInputElement)
    props.updateAttributes({ [name]: event.target.value });
}
</script>

<template>
  <NodeViewWrapper
    as="figure"
    class="ed-image"
    :class="{ 'is-selected': selected, 'has-error': altMissing }"
    :data-block-id="String(node.attrs.id ?? '')"
    contenteditable="false"
  >
    <div class="ed-image__frame" data-drag-handle>
      <img
        v-if="src && !failed"
        class="ed-image__img"
        :src="src"
        :alt="alt"
        draggable="false"
        @error="failed = true"
      />
      <div
        v-else
        class="ed-image__missing"
        role="img"
        :aria-label="alt || t('adminEditor.image.unavailable')"
      >
        {{ t('adminEditor.image.unavailable') }}
      </div>
      <button
        class="ed-image__remove"
        type="button"
        :aria-label="t('adminEditor.image.remove')"
        @click="deleteNode()"
      >
        <Trash2 :size="16" :stroke-width="ICON_STROKE" aria-hidden="true" />
      </button>
    </div>
    <div class="ed-image__fields">
      <label class="ed-image__field">
        <span>{{ t('adminEditor.image.alt') }}</span>
        <input
          type="text"
          :value="alt"
          maxlength="300"
          :aria-invalid="altMissing"
          :placeholder="t('adminEditor.image.altPlaceholder')"
          @input="setAttr('alt', $event)"
        />
      </label>
      <label class="ed-image__field">
        <span>{{ t('adminEditor.image.caption') }}</span>
        <input
          type="text"
          :value="caption"
          maxlength="300"
          :placeholder="t('adminEditor.image.captionPlaceholder')"
          @input="setAttr('caption', $event)"
        />
      </label>
    </div>
    <p v-if="altMissing" class="ed-image__error" role="alert">
      {{ t('adminEditor.image.altRequired') }}
    </p>
  </NodeViewWrapper>
</template>

<style scoped>
.ed-image {
  margin: 0;
  padding: var(--ag-space-3);
  border: 1.5px solid var(--ag-line);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  font-family: var(--ag-font-ui);
}
.ed-image.is-selected {
  border-color: var(--ag-pri);
  outline: 2px solid var(--ag-pri);
  outline-offset: 2px;
}
.ed-image.has-error {
  border-color: var(--ag-error);
}
.ed-image__frame {
  position: relative;
  display: flex;
  justify-content: center;
  border-radius: var(--ag-radius-sm);
  background: var(--ag-sunk);
  overflow: hidden;
}
.ed-image__img {
  display: block;
  max-inline-size: 100%;
  max-block-size: 320px;
  object-fit: contain;
}
.ed-image__missing {
  display: grid;
  place-items: center;
  min-block-size: 120px;
  color: var(--ag-mut);
  font-size: 13px;
}
.ed-image__remove {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
  inline-size: 36px;
  block-size: 36px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: var(--ag-e1);
  cursor: pointer;
}
.ed-image__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--ag-space-3);
  margin-block-start: var(--ag-space-3);
}
.ed-image__field {
  display: grid;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ag-ink2);
}
.ed-image__field input {
  min-block-size: 40px;
  padding-inline: 12px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  color: var(--ag-ink);
  font: inherit;
  font-weight: 500;
  font-size: 14px;
}
.ed-image__field input[aria-invalid='true'] {
  border-color: var(--ag-error);
}
.ed-image__error {
  margin: var(--ag-space-2) 0 0;
  color: var(--ag-error);
  font-size: 12.5px;
  font-weight: 600;
}
</style>
