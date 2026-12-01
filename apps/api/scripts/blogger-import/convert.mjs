/**
 * Blogger HTML -> Amigurumi article document (Tiptap-compatible, see packages/article-schema).
 *
 * Pure and deterministic: no network, no randomness. Images are returned as `img:<url>` placeholders in `mediaId`; the
 * importer uploads them and replaces the placeholders with real media ids before the article is validated and saved.
 *
 * Rules: headings h1/h2 -> level 2, h3-h6 -> level 3; lists become bullet/ordered lists (nested lists flattened);
 * lines separated by <br> become separate paragraphs (one instruction row each); bold/italic/links are kept as marks
 * (only http/https/mailto/tel links); everything else (styles, colours, scripts, iframes, tables) is reduced to text.
 */
import { createHash } from 'node:crypto';
import { parse } from 'node-html-parser';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'NOSCRIPT', 'FORM', 'OBJECT', 'EMBED']);

const SAFE_LINK = /^(https?:|mailto:|tel:)/i;

const clean = (text) =>
  text
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b\u200e\u200f\ufeff]/g, '')
    .replace(/\s+/g, ' ');

export function htmlToBlocks(html, { title = '' } = {}) {
  const root = parse(html, { blockTextElements: { script: false, style: false } });
  const blocks = [];
  const images = [];
  let inline = []; // current paragraph being built

  const pushText = (text, marks) => {
    const t = clean(text);
    if (!t) return;
    const last = inline[inline.length - 1];
    const key = JSON.stringify(marks);
    if (last && last.type === 'text' && JSON.stringify(last.marks ?? []) === key) last.text += t;
    else inline.push({ type: 'text', text: t, ...(marks.length ? { marks: [...marks] } : {}) });
  };

  function collectInline(node, marks) {
    if (node.nodeType === 3) return pushText(node.rawText ? decode(node.rawText) : '', marks);
    if (node.nodeType !== 1 || SKIP_TAGS.has(node.tagName)) return;
    const tag = node.tagName;
    if (tag === 'BR') return flushLine();
    if (tag === 'IMG') return addImage(node);
    if (tag === 'A' && node.querySelector('img')) {
      for (const child of node.childNodes) collectInline(child, marks);
      return;
    }
    let next = marks;
    if ((tag === 'B' || tag === 'STRONG') && !marks.some((m) => m.type === 'bold'))
      next = [...marks, { type: 'bold' }];
    else if ((tag === 'I' || tag === 'EM') && !marks.some((m) => m.type === 'italic'))
      next = [...marks, { type: 'italic' }];
    else if (tag === 'A') {
      const href = (node.getAttribute('href') ?? '').trim();
      if (SAFE_LINK.test(href) && href.length <= 2048 && !marks.some((m) => m.type === 'link'))
        next = [...marks, { type: 'link', attrs: { href } }];
    }
    for (const child of node.childNodes) collectInline(child, next);
  }

  function flushLine() {
    // trim leading/trailing spaces of the paragraph, drop empty ones
    while (inline.length && inline[0].type === 'text') {
      inline[0].text = inline[0].text.replace(/^ +/, '');
      if (inline[0].text) break;
      inline.shift();
    }
    while (inline.length && inline[inline.length - 1].type === 'text') {
      const last = inline[inline.length - 1];
      last.text = last.text.replace(/ +$/, '');
      if (last.text) break;
      inline.pop();
    }
    if (inline.length) blocks.push({ type: 'paragraph', content: inline.slice(0, 500) });
    inline = [];
  }

  function addImage(node) {
    const src = bestSrc(node);
    if (!src) return;
    flushLine();
    images.push(src);
    blocks.push({ type: 'image', url: src, alt: clean(node.getAttribute('alt') ?? '').trim() });
  }

  function walk(node) {
    if (node.nodeType === 3) return collectInline(node, []);
    if (node.nodeType !== 1 || SKIP_TAGS.has(node.tagName)) return;
    const tag = node.tagName;
    if (/^H[1-6]$/.test(tag)) {
      flushLine();
      const saved = inline;
      inline = [];
      for (const c of node.childNodes) collectInline(c, []);
      const content = inline;
      inline = saved;
      const text = content
        .map((n) => n.text ?? '')
        .join('')
        .trim();
      if (text)
        blocks.push({
          type: 'heading',
          level: tag === 'H1' || tag === 'H2' ? 2 : 3,
          content: stripMarks(content),
        });
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      flushLine();
      const items = [];
      for (const li of node.querySelectorAll('li')) {
        const saved = inline;
        inline = [];
        for (const c of li.childNodes)
          if (!(c.nodeType === 1 && (c.tagName === 'UL' || c.tagName === 'OL')))
            collectInline(c, []);
        flushLineInto(items);
        inline = saved;
      }
      if (items.length)
        blocks.push({
          type: tag === 'UL' ? 'bulletList' : 'orderedList',
          items: items.slice(0, 200),
        });
      return;
    }
    if (tag === 'TABLE') {
      flushLine();
      for (const row of node.querySelectorAll('tr')) {
        const cells = row
          .querySelectorAll('td,th')
          .map((c) => clean(decode(c.text)).trim())
          .filter(Boolean);
        if (cells.length)
          blocks.push({ type: 'paragraph', content: [{ type: 'text', text: cells.join(' | ') }] });
      }
      return;
    }
    if (tag === 'HR') return flushLine();
    if (
      tag === 'P' ||
      tag === 'BLOCKQUOTE' ||
      tag === 'DIV' ||
      tag === 'SPAN' ||
      tag === 'CENTER' ||
      tag === 'SECTION' ||
      tag === 'ARTICLE' ||
      tag === 'BODY' ||
      tag === 'HTML'
    ) {
      const structural =
        tag === 'P' ||
        tag === 'BLOCKQUOTE' ||
        tag === 'DIV' ||
        tag === 'CENTER' ||
        tag === 'SECTION' ||
        tag === 'ARTICLE';
      if (structural) flushLine();
      for (const child of node.childNodes) walk(child);
      if (structural) flushLine();
      return;
    }
    // other inline elements (b, i, a, u, font, ...)
    collectInline(node, []);
  }

  function flushLineInto(target) {
    // used for list items: one paragraph per item (lines inside one <li> are joined with a space)
    const parts = [];
    let cur = inline;
    inline = [];
    // join hardbreak-free: just trim
    while (cur.length && cur[0].type === 'text') {
      cur[0].text = cur[0].text.replace(/^ +/, '');
      if (cur[0].text) break;
      cur.shift();
    }
    while (cur.length && cur[cur.length - 1].type === 'text') {
      const l = cur[cur.length - 1];
      l.text = l.text.replace(/ +$/, '');
      if (l.text) break;
      cur.pop();
    }
    if (cur.length) target.push(cur.slice(0, 500));
    return parts;
  }

  for (const child of root.childNodes) walk(child);
  flushLine();

  // Drop a leading heading that only repeats the pattern title (the reader shows the title separately).
  const first = blocks[0];
  if (first?.type === 'heading') {
    const text = first.content
      .map((n) => n.text ?? '')
      .join('')
      .trim()
      .toLowerCase();
    const t = title.trim().toLowerCase();
    if (text && t && (t.startsWith(text.slice(0, 20)) || text.startsWith(t.slice(0, 20))))
      blocks.shift();
  }
  return { blocks: groupRows(tidyBlocks(blocks)), images: [...new Set(images)] };
}

const stripMarks = (content) =>
  content.map((n) => ({ type: 'text', text: n.text ?? '' })).filter((n) => n.text);

function decode(text) {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

/** Largest available Blogger rendition: the parent link's href (full size) when it is an image, else the img src. */
function bestSrc(img) {
  const parentHref =
    img.parentNode?.tagName === 'A' ? (img.parentNode.getAttribute('href') ?? '') : '';
  const src = img.getAttribute('src') ?? '';
  const pick =
    /\.(jpe?g|png|webp)(\?|$)/i.test(parentHref) ||
    /blogger\.googleusercontent|bp\.blogspot/.test(parentHref)
      ? parentHref
      : src;
  if (!/^https:\/\//i.test(pick)) return null;
  return upsize(pick);
}

/** Ask Blogger for a 1024 px rendition (sharp on phones, about 100 KB); never a tiny thumbnail. */
export function upsize(url) {
  return url
    .replace(/\/(s|w|h)\d+(-[a-z0-9-]+)?\//, '/s1024/')
    .replace(/=(s|w|h)\d+(-[a-z0-9-]+)?$/, '=s1024');
}

// ── to the article schema ────────────────────────────────────────────────

/**
 * @param {ReturnType<typeof htmlToBlocks>['blocks']} blocks
 * @param {{ seed: string, imageIds: Map<string,string>, fallbackAlt: string }} ctx
 */
export function blocksToArticle(blocks, { seed, imageIds, fallbackAlt }) {
  const hash = createHash('sha1').update(seed).digest('base64url').slice(0, 7);
  let n = 0;
  const id = () => `b_${hash}${(n++).toString(36).padStart(4, '0')}`;
  const content = [];
  for (const b of blocks) {
    if (content.length >= 500) break;
    if (b.type === 'paragraph')
      content.push({ type: 'paragraph', attrs: { id: id() }, content: b.content });
    else if (b.type === 'heading')
      content.push({ type: 'heading', attrs: { id: id(), level: b.level }, content: b.content });
    else if (b.type === 'image') {
      const mediaId = imageIds.get(b.url);
      if (mediaId)
        content.push({
          type: 'image',
          attrs: { id: id(), mediaId, alt: (b.alt || fallbackAlt).slice(0, 300) },
        });
    } else if (b.type === 'bulletList' || b.type === 'orderedList') {
      content.push({
        type: b.type,
        attrs: { id: id() },
        content: b.items.map((inl) => ({
          type: 'listItem',
          attrs: { id: id() },
          content: [{ type: 'paragraph', attrs: { id: id() }, content: inl }],
        })),
      });
    }
  }
  if (content.length === 0) throw new Error('article has no content');
  return { schemaVersion: 1, revision: 1, content: { type: 'doc', content } };
}

export function plainText(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type === 'paragraph' || b.type === 'heading')
      out.push(b.content.map((n) => n.text ?? '').join(''));
    else if (b.items) for (const item of b.items) out.push(item.map((n) => n.text ?? '').join(''));
  }
  return out.join('\n');
}

/**
 * Runs of 3+ consecutive SHORT paragraphs (instruction rows such as "R12: 6 sc (36)", materials, abbreviations) become one
 * bullet list: every row stays individually anchorable (list items), the article stays under the 500-block limit, and prose
 * paragraphs (longer than 160 characters) are left alone.
 */
export function groupRows(blocks) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length >= 3) {
      for (let i = 0; i < run.length; i += 200)
        out.push({ type: 'bulletList', items: run.slice(i, i + 200).map((b) => b.content) });
    } else out.push(...run);
    run = [];
  };
  for (const b of blocks) {
    if (b.type === 'paragraph' && b.content.map((n) => n.text ?? '').join('').length <= 160)
      run.push(b);
    else {
      flush();
      out.push(b);
    }
  }
  flush();
  return out;
}

// ── clean-up of plain-text markup that the authors typed into their posts ──────────────────────────────────────────

/**
 * The blogs contain Markdown-style leftovers typed by hand: "** note", "**bold**", "__x__", "# heading", "[text](http...)".
 * A balanced **...** pair becomes a real bold mark; any other "**" (including a leading "** " note marker) is removed;
 * link remnants keep their text; HTML entities that survived are decoded.
 */
export function cleanMarkup(text) {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\[([^\]]+)\]\((?:https?:)?\/\/[^)\s]*\)?/g, '$1')
    .replace(/\]\(https?:[^)\s]*\)?/g, '')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/__+/g, '');
}

function tidyInline(content) {
  const out = [];
  for (const node of content) {
    if (node.type !== 'text') {
      out.push(node);
      continue;
    }
    const text = cleanMarkup(node.text);
    const parts = text.split('**');
    const marks = node.marks ?? [];
    const push = (t, extra) => {
      if (!t) return;
      const m =
        extra && !marks.some((x) => x.type === 'bold') ? [...marks, { type: 'bold' }] : marks;
      out.push({ type: 'text', text: t, ...(m.length ? { marks: m } : {}) });
    };
    if (parts.length >= 3 && parts.length % 2 === 1) parts.forEach((t, i) => push(t, i % 2 === 1));
    else push(parts.join(''), false); // unbalanced or leading note marker: drop the asterisks
  }
  // a note marker may leave a leading space
  while (out.length && out[0].type === 'text') {
    out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, '') };
    if (out[0].text) break;
    out.shift();
  }
  return out.filter((n) => n.type !== 'text' || n.text.length > 0).slice(0, 500);
}

function tidyBlocks(blocks) {
  const result = [];
  for (const b of blocks) {
    if (b.type === 'paragraph' || b.type === 'heading') {
      const content = tidyInline(b.content);
      if (content.length) result.push({ ...b, content });
    } else if (b.items) {
      const items = b.items.map((inl) => tidyInline(inl)).filter((inl) => inl.length);
      if (items.length) result.push({ ...b, items });
    } else result.push(b);
  }
  return result;
}
