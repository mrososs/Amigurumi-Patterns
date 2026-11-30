import { Node, mergeAttributes } from '@tiptap/core';

export type CalloutVariant = 'important' | 'tip' | 'warning';
export const CALLOUT_VARIANTS: readonly CalloutVariant[] = ['important', 'tip', 'warning'];

function parseVariant(value: string | null): CalloutVariant {
  return CALLOUT_VARIANTS.find((v) => v === value) ?? 'important';
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Wraps the selection in a callout, switches its variant, or removes it when the variant is already set. */
      toggleCallout: (variant: CalloutVariant) => ReturnType;
    };
  }
}

/** "Important instruction" block: paragraphs only, one of three variants. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'paragraph+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'important',
        parseHTML: (element) => parseVariant(element.getAttribute('data-variant')),
        renderHTML: (attributes) => ({ 'data-variant': String(attributes.variant) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-callout]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const variant = parseVariant(
      typeof node.attrs.variant === 'string' ? node.attrs.variant : null,
    );
    return [
      'aside',
      mergeAttributes(HTMLAttributes, {
        'data-callout': '',
        class: `ag-callout ag-callout--${variant}`,
      }),
      0,
    ];
  },

  addCommands() {
    return {
      toggleCallout:
        (variant) =>
        ({ commands, editor, state }) => {
          if (editor.isActive(this.name, { variant })) return commands.lift(this.name);
          if (editor.isActive(this.name)) return commands.updateAttributes(this.name, { variant });
          if (commands.wrapIn(this.name, { variant })) return true;
          // Inside a table cell or list item a callout cannot wrap the text: add it after that top-level block.
          const { $from } = state.selection;
          return commands.insertContentAt($from.depth >= 1 ? $from.after(1) : $from.pos, {
            type: this.name,
            attrs: { variant },
            content: [{ type: 'paragraph' }],
          });
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { selection } = editor.state;
        if (!selection.empty || !editor.isActive(this.name)) return false;
        const { $from } = selection;
        const atStart = $from.parentOffset === 0 && $from.index($from.depth - 1) === 0;
        return atStart ? editor.commands.lift(this.name) : false;
      },
    };
  },
});
