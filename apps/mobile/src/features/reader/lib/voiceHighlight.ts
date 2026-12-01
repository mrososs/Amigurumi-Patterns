import { findBlockElement } from './position.ts';
import { rangeFor, registry } from './searchHighlight.ts';

/** Registry names used by the `::highlight(...)` rules in reader.css. */
export const SPEAKING_PARAGRAPH = 'ag-speaking';
export const SPEAKING_WORD = 'ag-speaking-word';

/** The word being spoken: UTF-16 offsets into the plain text of the block (same offsets as the reader search). */
export interface SpokenWord {
  start: number;
  end: number;
}

export interface VoiceHighlighter {
  /** `api` = CSS Custom Highlight API (the article DOM is not touched); `class` = older WebView, class on the paragraph. */
  readonly mode: 'api' | 'class';
  /** Mark the paragraph being read and, when the engine reports it, the word. `null` removes the marks. */
  show(blockId: string | null, word?: SpokenWord | null): void;
  clear(): void;
}

/**
 * Marks the paragraph (and word) the voice is reading WITHOUT changing the article DOM, with the same technique as the
 * reader search: the CSS Custom Highlight API, or a class on the paragraph where the WebView lacks it.
 * Ranges are built with `rangeFor`, the inverse of the article renderer's offset counting, so annotation `<mark>`s,
 * hard breaks and `data-ag-skip` nodes are handled exactly like search matches.
 */
export function createVoiceHighlighter(root: ParentNode): VoiceHighlighter {
  const supported = registry();
  let classed: HTMLElement | null = null;

  function clear(): void {
    if (supported) {
      supported.highlights.delete(SPEAKING_PARAGRAPH);
      supported.highlights.delete(SPEAKING_WORD);
    }
    classed?.classList.remove('ag-speaking');
    classed = null;
  }

  function show(blockId: string | null, word?: SpokenWord | null): void {
    const block = blockId ? findBlockElement(root, blockId) : null;
    if (!block) {
      clear();
      return;
    }
    if (!supported) {
      if (classed !== block) {
        classed?.classList.remove('ag-speaking');
        block.classList.add('ag-speaking');
        classed = block;
      }
      return;
    }
    const whole = block.ownerDocument.createRange();
    whole.selectNodeContents(block);
    supported.highlights.set(SPEAKING_PARAGRAPH, new supported.Highlight(whole));
    const spoken = word ? rangeFor(block, word.start, word.end) : null;
    if (spoken) {
      const highlight = new supported.Highlight(spoken) as { priority?: number };
      highlight.priority = 1; // the word paints over the paragraph
      supported.highlights.set(SPEAKING_WORD, highlight);
    } else {
      supported.highlights.delete(SPEAKING_WORD);
    }
  }

  return { mode: supported ? 'api' : 'class', show, clear };
}
