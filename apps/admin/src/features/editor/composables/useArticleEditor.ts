import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue';
import type { JSONContent } from '@tiptap/core';
import { Editor } from '@tiptap/vue-3';
import { generateUniqueIds } from '@tiptap/extension-unique-id';
import type { Locale, MediaRef } from '@amigurumi/contracts';
import type { ArticleDocument } from '@amigurumi/article-schema';
import { createArticleExtensions } from '../extensions/createExtensions.ts';
import { checkArticle, type ArticleCheck } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { debounce } from './debounce.ts';

export const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export interface ArticleEditorOptions {
  /** `ArticleDocument.content` of the stored pattern, or `null` for a new one. */
  initialContent: JSONContent | null;
  /** Article language: sets the editing surface's base direction. */
  locale: Ref<Locale>;
  getMedia: (mediaId: string) => MediaRef | undefined;
  placeholder: (locale: Locale) => string;
  label: () => string;
  /** Called immediately on every change with the content signature (used for the unsaved indicator). */
  onSignature: (signature: string) => void;
  /** Called when validation has run (debounced after changes, immediately at start). */
  onValidated: (check: ArticleCheck) => void;
  validationDelay?: number;
}

function withIds(
  content: JSONContent | null,
  extensions: ReturnType<typeof createArticleExtensions>,
) {
  return generateUniqueIds(content ?? EMPTY_DOC, extensions);
}

/**
 * Owns the Tiptap instance for one article. The editor is not reactive, so this exposes shallow refs:
 * the latest `json`, the latest validation `check` and the last `lastValid` document (the preview renders
 * that one, so an invalid draft never produces a partial render).
 */
export function useArticleEditor(options: ArticleEditorOptions) {
  const extensions = createArticleExtensions({
    getMedia: options.getMedia,
    placeholder: options.placeholder(options.locale.value),
  });

  const attributes = () => ({
    dir: options.locale.value === 'ar' ? 'rtl' : 'ltr',
    lang: options.locale.value,
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': options.label(),
    class: 'ed-prose',
  });

  const editor = new Editor({
    extensions,
    content: withIds(options.initialContent, extensions),
    editorProps: { attributes: attributes() },
  });

  const json = shallowRef<JSONContent>(editor.getJSON());
  const check = shallowRef<ArticleCheck>(checkArticle(editorJsonToArticle(json.value, 1)));
  const lastValid = shallowRef<ArticleDocument | null>(
    check.value.valid ? check.value.article : null,
  );

  function convert() {
    return editorJsonToArticle(json.value, 1);
  }

  function validate() {
    const result = checkArticle(convert());
    check.value = result;
    if (result.valid) lastValid.value = result.article;
    options.onValidated(result);
  }

  const scheduled = debounce(validate, options.validationDelay ?? 250);

  editor.on('update', () => {
    json.value = editor.getJSON();
    options.onSignature(JSON.stringify(convert().content));
    scheduled();
  });

  options.onSignature(JSON.stringify(convert().content));
  options.onValidated(check.value);

  watch(options.locale, (locale) => {
    editor.setOptions({ editorProps: { attributes: attributes() } });
    const placeholder = editor.extensionManager.extensions.find((e) => e.name === 'placeholder');
    const placeholderOptions: unknown = placeholder?.options;
    if (typeof placeholderOptions === 'object' && placeholderOptions !== null) {
      (placeholderOptions as { placeholder?: string }).placeholder = options.placeholder(locale);
      editor.view.dispatch(editor.state.tr);
    }
  });

  /** Replaces the whole document (for "reload theirs"). Ids already in the content are kept. */
  function setContent(content: JSONContent | null) {
    editor.commands.setContent(withIds(content, extensions), { emitUpdate: true });
    scheduled.cancel();
    validate();
  }

  /** Runs any pending validation now, so a save never works from a stale result. */
  function flush() {
    if (scheduled.pending) {
      scheduled.cancel();
      validate();
    }
  }

  /** Moves the caret to the block with this id and scrolls it into view. */
  function focusBlock(blockId: string): boolean {
    const found = { pos: -1 };
    editor.state.doc.descendants((node, pos) => {
      if (found.pos < 0 && node.attrs.id === blockId) found.pos = pos;
      return found.pos < 0;
    });
    if (found.pos < 0) return false;
    const node = editor.state.doc.nodeAt(found.pos);
    const chain = editor.chain().focus();
    if (node?.isAtom) chain.setNodeSelection(found.pos);
    else chain.setTextSelection(found.pos + 1);
    return chain.scrollIntoView().run();
  }

  onBeforeUnmount(() => {
    scheduled.cancel();
    editor.destroy();
  });

  return { editor, json, check, lastValid, setContent, flush, focusBlock };
}

export type ArticleEditorHandle = ReturnType<typeof useArticleEditor>;
