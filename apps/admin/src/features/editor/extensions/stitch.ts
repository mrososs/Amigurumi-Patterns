import { Mark, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    stitch: {
      toggleStitch: () => ReturnType;
      /** Marks crochet abbreviations and counts inside the selection (or the whole block when collapsed). */
      wrapStitches: () => ReturnType;
    };
  }
}

const DIGIT = '[0-9\\u0660-\\u0669]';
const NOT_WORD = '(?<![\\p{L}\\p{N}_])';
const NOT_WORD_AFTER = '(?![\\p{L}\\p{N}_])';
const ABBREVIATIONS =
  'sl\\s?st|sc|dc|hdc|tr|dtr|inc|dec|ch|sts?|MR|BLO|FLO|rep|sk|yo|rnds?|R' + DIGIT + '+';

/**
 * Crochet shorthand: a count in brackets `(12)`, a repeat `*6`, or an abbreviation (`sc`, `inc`,
 * `sl st`, `R3`), optionally led by its own number (`6 sc`).
 */
const STITCH_PATTERN = new RegExp(
  [
    `\\(\\s*${DIGIT}+\\s*\\)`,
    `\\*\\s*${DIGIT}+`,
    `${NOT_WORD}(?:${DIGIT}+\\s)?(?:${ABBREVIATIONS})${NOT_WORD_AFTER}`,
  ].join('|'),
  'gu',
);

export interface TextRange {
  from: number;
  to: number;
}

/** Ranges (offsets into `text`) that look like crochet abbreviations or stitch counts. */
export function findStitchRanges(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  for (const match of text.matchAll(STITCH_PATTERN)) {
    const from = match.index;
    ranges.push({ from, to: from + match[0].length });
  }
  return ranges;
}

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
