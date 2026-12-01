import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef, type App } from 'vue';
import { ArticleRenderer } from '@amigurumi/article-renderer';
import { article, paragraph } from '@amigurumi/article-schema';
import type { Highlight } from '@amigurumi/contracts';
import { createFakeApi, withApp, type Harness } from '../testing.ts';
import { useAnnotationActions } from './useAnnotationActions.ts';
import { useAnnotations } from './useAnnotations.ts';
import { GUARDED_EVENTS, useArticleClipboardGuard } from './useArticleClipboardGuard.ts';
import { useOncePerVisit } from './useContentProtection.ts';
import { useSelectionToolbar } from './useSelectionToolbar.ts';

const PATTERN_ID = '0197a1f0-0000-7000-8000-0000000007d1';
const NOW = '2026-12-01T10:00:00.000Z';
const TEXT = 'Place the safety eyes between rounds 11 and 12.';
const doc = article([paragraph('eyes', TEXT)], 1);

let harness: Harness<unknown> | null = null;
let rendered: { app: App; container: HTMLElement } | null = null;

afterEach(() => {
  harness?.unmount();
  harness = null;
  rendered?.app.unmount();
  rendered?.container.remove();
  rendered = null;
  document.getSelection()?.removeAllRanges();
});

/** The real article renderer in the document, so selections work on real nodes. */
function renderArticle(): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const app = createApp({
    render: () =>
      h(ArticleRenderer, {
        article: doc,
        locale: 'en',
        media: {},
        annotations: [],
        labels: { important: 'Important', tip: 'Tip', warning: 'Warning' },
      }),
  });
  app.mount(container);
  rendered = { app, container };
  return container;
}

function setup() {
  const container = renderArticle();
  const saved: Highlight[] = [];
  const { transport, requests } = createFakeApi((req) => {
    if (req.operationId === 'listHighlights') return { status: 200, body: { items: saved } };
    if (req.operationId === 'listStickyNotes') return { status: 200, body: { items: [] } };
    if (req.operationId === 'putHighlight') {
      const body = req.body as Omit<Highlight, 'id' | 'createdAt'>;
      const highlight: Highlight = { id: req.params.id ?? '', ...body, createdAt: NOW };
      saved.push(highlight);
      return { status: 200, body: highlight };
    }
    return undefined;
  });
  const root = ref<HTMLElement | null>(container);
  const h = withApp(() => {
    useArticleClipboardGuard(root);
    const selection = useSelectionToolbar(root, shallowRef(doc), { delayMs: 0 });
    const annotations = useAnnotations(ref(PATTERN_ID), shallowRef(doc), ref(true));
    const actions = useAnnotationActions({
      annotations,
      selection: selection.active,
      clearSelection: selection.clear,
      signedIn: ref(true),
      protectedPattern: ref(true),
      root,
      reattachId: ref(null),
      notify: () => undefined,
      notifyFailure: () => undefined,
      copyText: () => Promise.resolve(false),
    });
    return { selection, actions };
  }, transport);
  harness = h;
  return { container, h, requests, saved };
}

function selectText(container: HTMLElement, from: number, to: number): void {
  const block = container.querySelector('p.ag-p');
  const node = block?.firstChild;
  if (!node) throw new Error('article text not rendered');
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe('copy, cut, drag and context menu in the article', () => {
  it.each(GUARDED_EVENTS)('blocks %s on article text', (name) => {
    const { container } = setup();
    const target = container.querySelector('p.ag-p');
    if (!target) throw new Error('no paragraph');
    const event = new Event(name, { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("never blocks copy, cut or paste-adjacent events inside text fields (the reader's own notes, the notebook)", () => {
    const { container } = setup();
    const field = document.createElement('textarea');
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const optIn = document.createElement('div');
    optIn.setAttribute('data-ag-allow-clipboard', '');
    container.append(field, input, editable, optIn);
    for (const target of [field, input, editable, optIn]) {
      for (const name of GUARDED_EVENTS) {
        const event = new Event(name, { bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        expect(event.defaultPrevented, `${target.tagName} ${name}`).toBe(false);
      }
    }
  });

  it('does not affect copy outside the article element (a notes textarea elsewhere on the page)', () => {
    setup();
    const outside = document.createElement('textarea');
    document.body.append(outside);
    const event = new Event('copy', { bubbles: true, cancelable: true });
    outside.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    outside.remove();
  });
});

describe('selection, highlight and notes keep working next to the guard', () => {
  it('still reads the selection and creates a highlight after a blocked copy attempt', async () => {
    const { container, h, requests, saved } = setup();
    selectText(container, 6, 21);
    h.result.selection.update();
    await nextTick();
    expect(h.result.selection.active.value?.text).toBe('the safety eyes');

    const copy = new Event('copy', { bubbles: true, cancelable: true });
    container.querySelector('p.ag-p')?.dispatchEvent(copy);
    expect(copy.defaultPrevented).toBe(true);
    // The selection survived the blocked copy: nothing about it was cleared.
    expect(document.getSelection()?.toString()).toBe('the safety eyes');
    expect(h.result.selection.active.value).not.toBeNull();

    await h.result.actions.highlight();
    const put = requests.filter((r) => r.operationId === 'putHighlight');
    expect(put).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.anchor.quote).toBe('the safety eyes');
  });

  it('opens the note editor from a selection', () => {
    const { container, h } = setup();
    selectText(container, 6, 21);
    h.result.selection.update();
    h.result.actions.addNote();
    expect(h.result.actions.noteSheet.open).toBe(true);
    expect(h.result.actions.noteSheet.anchor?.quote).toBe('the safety eyes');
  });

  it('does not use user-select: none on the article (selection is how highlights and notes start)', () => {
    const css = readFileSync(join(import.meta.dirname, '..', 'reader.css'), 'utf8');
    const article = /\.ag-article\s*\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(article).toContain('user-select: text');
    expect(article).not.toContain('user-select: none');
  });
});

describe('the one-time notice', () => {
  it('appears once when protection becomes allowed and not again until the next visit', async () => {
    const allowed = ref(false);
    const once = useOncePerVisit(allowed);
    expect(once.visible.value).toBe(false);
    allowed.value = true;
    await nextTick();
    expect(once.visible.value).toBe(true);

    // Re-checks, re-renders and repeated "allowed" never toggle it.
    allowed.value = false;
    await nextTick();
    allowed.value = true;
    await nextTick();
    expect(once.visible.value).toBe(true);

    // Leaving the reader ends the visit; coming back (while still allowed) shows it once more.
    once.endVisit();
    expect(once.visible.value).toBe(false);
    once.startVisit();
    expect(once.visible.value).toBe(true);
    once.startVisit();
    expect(once.visible.value).toBe(true);
  });
});
