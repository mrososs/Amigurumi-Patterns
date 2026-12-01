import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPEAKING_PARAGRAPH, SPEAKING_WORD, createVoiceHighlighter } from './voiceHighlight.ts';

/** `<p>` with an annotation mark, a hard break and a skipped node: the offsets must still land on the right words. */
function article(): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML =
    '<p data-block-id="b_one00001">Make <mark class="ag-annotation">a magic</mark> ring</p>' +
    '<p data-block-id="b_two00002">first line<br>second<span data-ag-skip>(skip)</span> line</p>';
  document.body.append(root);
  return root;
}

class FakeHighlight {
  ranges: Range[];
  priority = 0;
  constructor(...ranges: Range[]) {
    this.ranges = ranges;
  }
}

function stubHighlightApi(): Map<string, FakeHighlight> {
  const map = new Map<string, FakeHighlight>();
  vi.stubGlobal('CSS', {
    highlights: {
      set: (name: string, value: FakeHighlight) => map.set(name, value),
      delete: (name: string) => map.delete(name),
    },
  });
  vi.stubGlobal('Highlight', FakeHighlight);
  return map;
}

let root: HTMLElement;
beforeEach(() => {
  root = article();
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('spoken paragraph and word highlight', () => {
  it('uses the CSS Custom Highlight API without touching the article DOM', () => {
    const registry = stubHighlightApi();
    const before = root.innerHTML;
    const marker = createVoiceHighlighter(root);
    expect(marker.mode).toBe('api');
    marker.show('b_one00001', { start: 5, end: 12 });
    expect(root.innerHTML).toBe(before); // no class, no wrapper
    expect(registry.get(SPEAKING_PARAGRAPH)?.ranges).toHaveLength(1);
    const word = registry.get(SPEAKING_WORD);
    // offsets 5..12 of "Make a magic ring" (the text spans the annotation mark) are "a magic"
    expect(word?.ranges[0]?.toString()).toBe('a magic');
    expect(word?.priority).toBe(1);
    marker.clear();
    expect(registry.size).toBe(0);
  });

  it('maps hard breaks (one character) and skips data-ag-skip text, like the reader search', () => {
    const registry = stubHighlightApi();
    const marker = createVoiceHighlighter(root);
    // "first line" is 10 chars, <br> is 1, so "second" starts at 11
    marker.show('b_two00002', { start: 11, end: 17 });
    expect(registry.get(SPEAKING_WORD)?.ranges[0]?.toString()).toBe('second');
    // the skipped "(skip)" text counts nothing: offset 17 is the end of "second" and 22 the end of " line"
    marker.show('b_two00002', { start: 17, end: 22 });
    const range = registry.get(SPEAKING_WORD)?.ranges[0];
    expect(range?.startContainer.textContent).toBe('second');
    expect(range?.startOffset).toBe(6);
    expect(range?.endContainer.textContent).toBe(' line');
    expect(range?.endOffset).toBe(5);
  });

  it('marks only the paragraph when no word is known, and moves between paragraphs', () => {
    const registry = stubHighlightApi();
    const marker = createVoiceHighlighter(root);
    marker.show('b_one00001', { start: 0, end: 4 });
    marker.show('b_two00002');
    expect(registry.has(SPEAKING_WORD)).toBe(false);
    expect(registry.get(SPEAKING_PARAGRAPH)?.ranges[0]?.toString()).toContain('first line');
    marker.show('b_missing_x');
    expect(registry.size).toBe(0);
  });

  it('falls back to a class on the paragraph where the WebView has no highlight API', () => {
    const marker = createVoiceHighlighter(root);
    expect(marker.mode).toBe('class');
    const one = root.querySelector('[data-block-id="b_one00001"]');
    const two = root.querySelector('[data-block-id="b_two00002"]');
    marker.show('b_one00001', { start: 0, end: 4 });
    expect(one?.classList.contains('ag-speaking')).toBe(true);
    marker.show('b_two00002');
    expect(one?.classList.contains('ag-speaking')).toBe(false);
    expect(two?.classList.contains('ag-speaking')).toBe(true);
    marker.clear();
    expect(two?.classList.contains('ag-speaking')).toBe(false);
  });
});
