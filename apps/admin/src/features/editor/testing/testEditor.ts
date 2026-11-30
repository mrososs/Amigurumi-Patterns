import { Editor, type JSONContent } from '@tiptap/core';
import { createArticleExtensions } from '../extensions/createExtensions.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { checkArticle, type ArticleCheck } from '../model/issues.ts';

/** Test helper: a real Tiptap editor with the production extension set, attached to a detached element. */
export async function createTestEditor(content?: JSONContent | string): Promise<Editor> {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: createArticleExtensions(),
    content: content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  // UniqueID assigns ids to the initial content in the editor's create event (next macrotask).
  await settle();
  return editor;
}

/** Lets Tiptap's deferred create event run. */
export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The editor document typed as plain JSON content (what the article converter takes). */
export function docJson(editor: Editor): JSONContent {
  return editor.getJSON();
}

export function checkEditor(editor: Editor, revision = 1): ArticleCheck {
  return checkArticle(editorJsonToArticle(docJson(editor), revision));
}

/** Every `attrs.id` in an editor document, in document order. */
export function idsOf(json: JSONContent): string[] {
  const ids: string[] = [];
  const visit = (node: JSONContent) => {
    const id: unknown = node.attrs?.id;
    if (typeof id === 'string') ids.push(id);
    for (const child of node.content ?? []) visit(child);
  };
  visit(json);
  return ids;
}
