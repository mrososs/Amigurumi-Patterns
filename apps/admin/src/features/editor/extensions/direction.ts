import { Extension } from '@tiptap/core';

export type BlockDirection = 'auto' | 'ltr' | 'rtl';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    direction: {
      /** Sets the direction override of every selected paragraph or heading. `auto` clears it. */
      setDirection: (dir: BlockDirection) => ReturnType;
    };
  }
}

function parseDirection(value: string | null): BlockDirection | null {
  return value === 'ltr' || value === 'rtl' ? value : null;
}

/**
 * Text direction per block. The default is `dir="auto"` (each block follows its first strong character);
 * `attrs.dir` stores an explicit `ltr` / `rtl` override, `null` means auto and is omitted from the document.
 */
export const Direction = Extension.create({
  name: 'direction',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => parseDirection(element.getAttribute('dir')),
            renderHTML: (attributes) => {
              const dir = parseDirection(
                typeof attributes.dir === 'string' ? attributes.dir : null,
              );
              return { dir: dir ?? 'auto' };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setDirection:
        (dir) =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          const changed = { value: false };
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return;
            const next = dir === 'auto' ? null : dir;
            if ((node.attrs.dir ?? null) !== next) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, dir: next });
              changed.value = true;
            }
          });
          if (changed.value && dispatch) dispatch(tr);
          return changed.value;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Alt-r': () => this.editor.commands.setDirection('rtl'),
      'Mod-Alt-l': () => this.editor.commands.setDirection('ltr'),
    };
  },
});
