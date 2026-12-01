import {
  article,
  blockId,
  heading,
  listItem,
  paragraph,
  text,
  type ArticleDocument,
  type BlockNode,
  type InlineNode,
  type TableNode,
} from '@amigurumi/article-schema';
import { bi, checkpoint, rich, roundText, type Bi, type Lang } from './crochet.ts';
import type { DesignSpec } from './designs.ts';
import { buildPart, type PartDoc } from './parts.ts';
import { PHOTOS, mediaIdOf } from './photos.ts';

const LABELS = {
  materials: bi('المواد والأدوات', 'Materials and tools'),
  sizes: bi('مقاسات الخيط والإبرة', 'Yarn and hook sizes'),
  abbreviations: bi('الاختصارات', 'Abbreviations'),
  pattern: bi('طريقة العمل', 'Pattern'),
  assembly: bi('التجميع', 'Assembly'),
  finishing: bi('اللمسات الأخيرة والعناية', 'Finishing and care'),
  credits: bi('الحقوق والمصادر', 'Credits and sources'),
  piece: bi('القطعة', 'Piece'),
  yarn: bi('الخيط', 'Yarn'),
  hook: bi('الإبرة', 'Hook'),
};

const SPIRAL_NOTE = bi(
  'اعملي في دورات حلزونية متصلة: لا تصلي الدورات ولا تقلبي العمل إلا إذا طُلب ذلك صراحة.',
  'Work in continuous spiral rounds: do not join rounds and do not turn your work unless the pattern says so.',
);
const SAFETY_NOTE = bi(
  'للصغار دون ثلاث سنوات: لا تستعملي قطعاً صغيرة منفصلة، وافحصي كل الغرز والخياطة قبل تسليم اللعبة.',
  'For children under three: avoid small loose parts, and check every stitch and seam before handing the toy over.',
);

const ABBREVIATIONS: Bi[] = [
  bi('غرزة مفردة (sc)', 'sc: single crochet'),
  bi('زيادة: غرزتان مفردتان في الغرزة نفسها (inc)', 'inc: two sc in the same stitch'),
  bi('إنقاص: غرزتان مفردتان معاً (dec)', 'dec: sc two stitches together'),
  bi('حلقة سحرية (MR)', 'MR: magic ring'),
  bi('غرزة وصل (sl st)', 'sl st: slip stitch'),
  bi('الحلقة الخلفية فقط (blo)', 'blo: back loops only'),
  bi('سلسلة (ch)', 'ch: chain'),
];

/** Unique, readable block ids: `b_<tag>_<n>`. */
function idFactory() {
  let n = 0;
  return (tag: string): string => {
    n += 1;
    return `${tag}_${n}`;
  };
}

type Ids = ReturnType<typeof idFactory>;
type Cell = TableNode['content'][number]['content'][number];

function bulletList(id: Ids, tag: string, items: InlineNode[][]): BlockNode {
  const slug = id(tag);
  return {
    type: 'bulletList',
    attrs: { id: blockId(slug) },
    content: items.map((content, i) => listItem(`${slug}_${i + 1}`, content)),
  };
}

function orderedList(id: Ids, tag: string, items: InlineNode[][], start: number): BlockNode {
  const slug = id(tag);
  return {
    type: 'orderedList',
    attrs: { id: blockId(slug), ...(start > 1 ? { start } : {}) },
    content: items.map((content, i) => listItem(`${slug}_${i + 1}`, content)),
  };
}

function callout(
  id: Ids,
  variant: 'important' | 'tip' | 'warning',
  content: InlineNode[],
): BlockNode {
  const slug = id('callout');
  return {
    type: 'callout',
    attrs: { id: blockId(slug), variant },
    content: [paragraph(`${slug}_p`, content)],
  };
}

function table(id: Ids, header: string[], rows: string[][]): BlockNode {
  const slug = id('table');
  const cell = (kind: Cell['type'], r: number, c: number, value: string): Cell => ({
    type: kind,
    attrs: { id: blockId(`${slug}_${r}_${c}`) },
    content: [paragraph(`${slug}_${r}_${c}_p`, value)],
  });
  return {
    type: 'table',
    attrs: { id: blockId(slug) },
    content: [header, ...rows].map((row, r) => ({
      type: 'tableRow' as const,
      attrs: { id: blockId(`${slug}_row${r}`) },
      content: row.map((value, c) => cell(r === 0 ? 'tableHeader' : 'tableCell', r, c, value)),
    })),
  };
}

function image(id: Ids, photo: keyof typeof PHOTOS, lang: Lang, caption: Bi): BlockNode {
  return {
    type: 'image',
    attrs: {
      id: blockId(id('image')),
      mediaId: mediaIdOf(photo),
      alt: PHOTOS[photo].alt[lang],
      caption: caption[lang],
    },
  };
}

function linkText(label: string, href: string): InlineNode {
  return { type: 'text', text: label, marks: [{ type: 'link', attrs: { href } }] };
}

function partBlocks(id: Ids, lang: Lang, part: PartDoc, long: boolean): BlockNode[] {
  const out: BlockNode[] = [
    heading(id('part'), 3, part.title[lang]),
    paragraph(id('partintro'), rich(part.intro[lang])),
  ];
  const rows = part.rounds;
  if (long) {
    for (let i = 0; i < rows.length; i += 4) {
      const chunk = rows.slice(i, i + 4);
      out.push(
        orderedList(
          id,
          'rows',
          chunk.map((r) => rich(roundText(lang, r))),
          chunk[0]?.n ?? 1,
        ),
      );
      const last = chunk[chunk.length - 1];
      if (last && i + 4 < rows.length) {
        out.push(paragraph(id('check'), rich(checkpoint(lang, last.count))));
      }
    }
  } else {
    out.push(
      orderedList(
        id,
        'rows',
        rows.map((r) => rich(roundText(lang, r))),
        1,
      ),
    );
  }
  if (part.tip && (long || part.qty === 1)) {
    out.push(callout(id, 'tip', rich(part.tip[lang])));
  }
  out.push(paragraph(id('partout'), rich(part.outro[lang])));
  return out;
}

function materials(spec: DesignSpec): Bi[] {
  const items: Bi[] = [
    bi(
      `خيط قطن بسماكة DK (8 خيوط): ${spec.colours.main.ar} و${spec.colours.accent.ar}`,
      `Cotton yarn, DK weight (8 ply): ${spec.colours.main.en} and ${spec.colours.accent.en}`,
    ),
    bi(
      `إبرة كروشيه مقاس ${spec.hookMm} ملم، أو أصغر بقياس واحد ليبقى النسيج محكماً`,
      `${spec.hookMm} mm crochet hook, or one size smaller so the fabric stays tight`,
    ),
  ];
  if (spec.category === 'brooches') {
    items.push(bi('دبوس بروش بطول 25 ملم', 'A 25 mm brooch pin'));
  } else if (spec.category !== 'baskets') {
    items.push(
      spec.eyes
        ? bi('عينا أمان قطرهما 8 ملم', '8 mm safety eyes')
        : bi('خيط تطريز أسود للعينين والفم', 'Black embroidery thread for the eyes and mouth'),
    );
    items.push(bi('حشوة ألياف بوليستر', 'Polyester fibre fill'));
  }
  items.push(bi('إبرة تطريز وعلّامات غرز ومقص', 'Tapestry needle, stitch markers and scissors'));
  return items;
}

/** Builds the full bilingual article for a design. Every document passes `parseArticle`. */
export function buildArticle(spec: DesignSpec, lang: Lang, revision = 1): ArticleDocument {
  const id = idFactory();
  const long = spec.long ?? false;
  const parts = spec.parts.map(buildPart);
  const blocks: BlockNode[] = [];

  blocks.push(paragraph(id('intro'), rich(spec.intro[0][lang])));
  blocks.push(image(id, spec.cover, lang, spec.title));
  blocks.push(paragraph(id('intro'), rich(spec.intro[1][lang])));
  blocks.push(
    paragraph(id('size'), [
      text(lang === 'ar' ? 'المقاس النهائي: ' : 'Finished size: ', ['bold']),
      text(lang === 'ar' ? `نحو ${spec.sizeCm} سم` : `about ${spec.sizeCm} cm`),
    ]),
  );

  blocks.push(heading(id('materials'), 2, LABELS.materials[lang]));
  blocks.push(
    bulletList(
      id,
      'materials',
      materials(spec).map((m) => rich(m[lang])),
    ),
  );

  blocks.push(heading(id('sizes'), 2, LABELS.sizes[lang]));
  blocks.push(
    table(
      id,
      [LABELS.piece[lang], LABELS.yarn[lang], LABELS.hook[lang]],
      parts.map((p) => [
        p.name[lang],
        (p.accent ? spec.colours.accent : spec.colours.main)[lang],
        `${spec.hookMm} ${lang === 'ar' ? 'ملم' : 'mm'}`,
      ]),
    ),
  );
  blocks.push(callout(id, 'important', rich(SPIRAL_NOTE[lang])));
  if (spec.tags.includes('baby-safe')) blocks.push(callout(id, 'warning', rich(SAFETY_NOTE[lang])));

  blocks.push(heading(id('abbr'), 2, LABELS.abbreviations[lang]));
  blocks.push(
    bulletList(
      id,
      'abbr',
      ABBREVIATIONS.map((a) => rich(a[lang])),
    ),
  );

  blocks.push(heading(id('pattern'), 2, LABELS.pattern[lang]));
  spec.parts.forEach((_, i) => {
    const part = parts[i];
    if (!part) return;
    blocks.push(...partBlocks(id, lang, part, long));
    const extra = spec.extraImages[i];
    if (extra && (i < 2 || long)) blocks.push(image(id, extra.photo, lang, extra.caption));
  });

  blocks.push(heading(id('assembly'), 2, LABELS.assembly[lang]));
  const assembly: InlineNode[][] = parts
    .slice(1)
    .map((p) =>
      rich(
        lang === 'ar'
          ? `ثبّتي ${p.name.ar} بالدبابيس أولاً وراجعي موضعها من الأمام ومن الجانب، ثم خيّطيها بغرز صغيرة.`
          : `Pin the ${p.name.en.toLowerCase()} in place first and check its position from the front and the side, then sew it on with small stitches.`,
      ),
    );
  assembly.push(
    rich(
      lang === 'ar'
        ? 'أخفي كل الأطراف داخل القطعة وقصّي الزائد.'
        : 'Weave every end inside the piece and trim the excess.',
    ),
  );
  blocks.push(orderedList(id, 'assembly', assembly, 1));

  blocks.push(heading(id('finish'), 2, LABELS.finishing[lang]));
  blocks.push(paragraph(id('finish'), rich(spec.finish[lang])));

  blocks.push(heading(id('credits'), 2, LABELS.credits[lang]));
  blocks.push(
    paragraph(id('designer'), [
      text(lang === 'ar' ? 'تصميم: ' : 'Designed by ', ['bold']),
      text(spec.designer[lang]),
    ]),
  );
  blocks.push(
    bulletList(
      id,
      'credit',
      spec.credits.map((c) => [c.url ? linkText(c.label[lang], c.url) : text(c.label[lang])]),
    ),
  );

  return article(blocks, revision);
}
