import { Mark, mergeAttributes } from '@tiptap/core';
import { findStitchRanges } from './stitchRanges.ts';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    stitch: {
      toggleStitch: () => ReturnType;
      /** Marks crochet abbreviations and counts inside the selection (or the whole block when collapsed). */
      wrapStitches: () => ReturnType;
    };
  }
}

export { findStitchRanges, type TextRange } from './stitchRanges.ts';

/** Inline mark for crochet abbreviations and counts. The renderer isolates it as LTR with tabular numerals. */
export const Stitch = Mark.create({
  name: 'stitch',
  inclusive: false,

  parseHTML() {
    return [{ tag: 'span[data-stitch]' }, { tag: 'span.ag-stitch' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-stitch': '', class: 'ag-stitch' }), 0];
  },

  addCommands() {
    return {
      toggleStitch:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      wrapStitches:
        () =>
        ({ state, tr, dispatch }) => {
          const { selection, doc } = state;
          let { from, to } = selection;
          if (from === to) {
            const $pos = selection.$from;
            if (!$pos.parent.isTextblock) return false;
            from = $pos.start();
            to = $pos.end();
          }
          const markType = state.schema.marks[this.name];
          if (!markType) return false;
          const changed = { value: false };
          doc.nodesBetween(from, to, (node, pos) => {
            if (!node.isText || !node.text) return;
            const start = Math.max(from, pos);
            const end = Math.min(to, pos + node.nodeSize);
            const slice = node.text.slice(start - pos, end - pos);
            for (const range of findStitchRanges(slice)) {
              tr.addMark(start + range.from, start + range.to, markType.create());
              changed.value = true;
            }
          });
          if (changed.value && dispatch) dispatch(tr);
          return changed.value;
        },
    };
  },

  addKeyboardShortcuts() {
    return { 'Mod-Alt-c': () => this.editor.commands.toggleStitch() };
  },
});
