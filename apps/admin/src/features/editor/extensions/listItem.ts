import { Node, mergeAttributes } from '@tiptap/core';

/**
 * List item that holds paragraphs only. The shared article schema has no nested lists, so every
 * instruction row stays directly anchorable; `Tab` is therefore not bound and nesting is impossible.
 */
export const ArticleListItem = Node.create({
  name: 'listItem',
  content: 'paragraph+',
  defining: true,

  parseHTML() {
    return [{ tag: 'li' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['li', mergeAttributes(HTMLAttributes), 0];
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      'Shift-Tab': () => this.editor.commands.liftListItem(this.name),
    };
  },
});
