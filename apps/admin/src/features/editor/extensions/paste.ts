import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { isSafeUrl } from '@amigurumi/article-schema';

/** Elements removed together with their content. */
const DROP = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'noscript',
  'template',
  'img',
  'picture',
  'video',
  'audio',
  'canvas',
  'link',
  'meta',
  'title',
  'head',
]);

/** Elements kept (after their attributes are reduced). Everything else is unwrapped, keeping its children. */
const KEEP = new Set([
  'p',
  'div',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'strong',
  'b',
  'em',
  'i',
  'a',
  'br',
  'span',
  'aside',
  'figure',
]);

const HEADING_MAP: Record<string, string> = { h1: 'h2', h4: 'h3', h5: 'h3', h6: 'h3' };
const STYLE_ELEMENTS = new Set(['span', 'b', 'strong', 'i', 'em']);

function allowedStyle(style: string): string {
  return style
    .split(';')
    .map((part) => part.trim())
    .filter((part) => /^font-(weight|style)\s*:\s*[a-z0-9]+$/iu.test(part))
    .join('; ');
}

function cleanAttributes(el: Element, tag: string): void {
  const keep = new Map<string, string>();
  const get = (name: string) => el.getAttribute(name);
  const dir = get('dir');
  if ((tag === 'p' || tag === 'h2' || tag === 'h3') && (dir === 'ltr' || dir === 'rtl'))
    keep.set('dir', dir);
  if (tag === 'a') {
    const href = get('href');
    if (href && isSafeUrl(href)) keep.set('href', href);
  }
  if (tag === 'ol') {
    const start = get('start');
    if (start && /^\d{1,4}$/u.test(start)) keep.set('start', start);
  }
  if (tag === 'span' && el.hasAttribute('data-stitch')) keep.set('data-stitch', '');
  if (tag === 'aside' && el.hasAttribute('data-callout')) {
    keep.set('data-callout', '');
    keep.set('data-variant', get('data-variant') ?? 'important');
  }
  if (tag === 'figure' && el.hasAttribute('data-image')) {
    keep.set('data-image', '');
    for (const name of ['data-media-id', 'data-alt', 'data-caption']) {
      const value = get(name);
      if (value !== null) keep.set(name, value);
    }
  }
  if (STYLE_ELEMENTS.has(tag)) {
    const style = allowedStyle(get('style') ?? '');
    if (style) keep.set('style', style);
  }
  for (const name of el.getAttributeNames()) el.removeAttribute(name);
  for (const [name, value] of keep) el.setAttribute(name, value);
}

function sanitizeChildren(parent: Node, doc: Document): void {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 3) {
      child.nodeValue = (child.nodeValue ?? '').normalize('NFC');
      continue;
    }
    if (child.nodeType !== 1) {
      parent.removeChild(child);
      continue;
    }
    const el = child as Element;
    let tag = el.tagName.toLowerCase();
    if (DROP.has(tag)) {
      parent.removeChild(el);
      continue;
    }
    const mapped = HEADING_MAP[tag];
    let target: Element = el;
    if (mapped) {
      target = doc.createElement(mapped);
      while (el.firstChild) target.appendChild(el.firstChild);
      for (const name of el.getAttributeNames()) {
        const value = el.getAttribute(name);
        if (value !== null) target.setAttribute(name, value);
      }
      parent.replaceChild(target, el);
      tag = mapped;
    }
    const unsafeLink = tag === 'a' && !isSafeUrl(target.getAttribute('href') ?? '');
    if (!KEEP.has(tag) || unsafeLink) {
      sanitizeChildren(target, doc);
      while (target.firstChild) parent.insertBefore(target.firstChild, target);
      parent.removeChild(target);
      continue;
    }
    cleanAttributes(target, tag);
    sanitizeChildren(target, doc);
  }
}

/**
 * Reduces pasted HTML to the allowed node set before the editor parses it: scripts, styles, embeds, images,
 * event handlers, classes, ids, `data-id`s and colspans never get in; unsafe links lose their `href`; text is NFC.
 * Parsing happens in an inert document, so nothing executes or loads.
 */
export function sanitizePastedHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeChildren(doc.body, doc);
  // Reading (never assigning) the serialised markup of a detached, sanitised tree for ProseMirror's parser.
  return doc.body.innerHTML;
}

export function normalizePastedText(text: string): string {
  return text.normalize('NFC');
}

/** Pasted and dropped content is reduced to the article schema. Pasted blocks get fresh ids (ids are stripped). */
export const ArticlePaste = Extension.create({
  name: 'articlePaste',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('articlePaste'),
        props: {
          transformPastedHTML: (html) => sanitizePastedHtml(html),
          transformPastedText: (text) => normalizePastedText(text),
        },
      }),
    ];
  },
});
