<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { EditorContent } from '@tiptap/vue-3';
import type { Editor } from '@tiptap/vue-3';
import { useEditorContext } from '../composables/context.ts';
import { editorSurfaceVars } from '../model/previewTheme.ts';
import EditorToolbar from './EditorToolbar.vue';
import LinkDialog from './LinkDialog.vue';
import MediaPickerDialog from './MediaPickerDialog.vue';

const props = defineProps<{ editor: Editor }>();
const { draft, registry, canEdit } = useEditorContext();

watchEffect(() => {
  props.editor.setEditable(canEdit.value);
});

const surface = computed(() => editorSurfaceVars(draft.form.locale));
const linkOpen = ref(false);
const linkHref = ref<string | null>(null);
const imageOpen = ref(false);

function openLink() {
  if (!canEdit.value) return;
  const href: unknown = props.editor.getAttributes('link').href;
  linkHref.value = typeof href === 'string' ? href : null;
  linkOpen.value = true;
}

function applyLink(href: string) {
  const { editor } = props;
  const chain = editor.chain().focus();
  if (editor.isActive('link') || !editor.state.selection.empty) {
    chain.extendMarkRange('link').setLink({ href }).run();
  } else {
    chain
      .insertContent({
        type: 'text',
        text: href,
        marks: [{ type: 'link', attrs: { href } }],
      })
      .run();
  }
  linkOpen.value = false;
}

function removeLink() {
  props.editor.chain().focus().extendMarkRange('link').unsetLink().run();
  linkOpen.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openLink();
  }
}

function insertImage(payload: { alt: string; caption: string; asset: { id: string } }) {
  props.editor
    .chain()
    .focus()
    .insertImage({ mediaId: payload.asset.id, alt: payload.alt, caption: payload.caption })
    .run();
  imageOpen.value = false;
}
</script>

<template>
  <div class="ed-body" @keydown.capture="onKeydown">
    <EditorToolbar v-if="canEdit" :editor="editor" @link="openLink" @image="imageOpen = true" />
    <EditorContent :editor="editor" class="ed-body__content" :style="surface" />
    <LinkDialog
      :open="linkOpen"
      :href="linkHref"
      @close="linkOpen = false"
      @apply="applyLink"
      @remove="removeLink"
    />
    <MediaPickerDialog
      :open="imageOpen"
      mode="image"
      :locale="draft.form.locale"
      :registry="registry"
      @close="imageOpen = false"
      @image="insertImage"
    />
  </div>
</template>
