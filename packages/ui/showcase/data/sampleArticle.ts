import {
  article,
  blockId,
  blockText,
  heading,
  listItem,
  listTextBlocks,
  paragraph,
  text,
  type ArticleDocument,
  type BlockNode,
  type InlineNode,
  type TableNode,
} from '@amigurumi/article-schema';
import type { HighlightColorName, RenderedAnnotation } from '@amigurumi/article-renderer';
import type { MediaRef } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/design-tokens';

/**
 * A realistic, bilingual sample pattern ("Badr & Anis") built only with the shared article-schema builders.
 * It exercises every node type: headings, paragraphs with marks, lists, a table, the three callout variants,
 * inline images, stitch marks (LTR-isolated inside Arabic) and highlight / note annotations in all five colours.
 */

export const IMAGE_STEP_ID = '5a1b7a9e-3c1d-4e53-9a0e-3a1f6d9b2c01';
export const IMAGE_EARS_ID = '5a1b7a9e-3c1d-4e53-9a0e-3a1f6d9b2c02';

interface Copy {
  materialsTitle: string;
  intro: InlineNode[];
  materials: string[];
  abbreviationsTitle: string;
  tableHeader: [string, string];
  abbreviations: [string, string][];
  headTitle: string;
  yarnTitle: string;
  rows: InlineNode[][];
  important: string;
  tip: string;
  warning: string;
  bodyTitle: string;
  body: string;
  colourAlt: string;
  colourCaption: string;
  earsTitle: string;
  ears: string;
  earsAlt: string;
  earsCaption: string;
  source: InlineNode[];
}

const link = (label: string): InlineNode => ({
  type: 'text',
  text: label,
  marks: [{ type: 'link', attrs: { href: 'https://www.arabamigurumi.com/' } }],
});

const COPY: Record<LocaleCode, Copy> = {
  en: {
    materialsTitle: 'Materials and tools',
    intro: [
      text('Two little crochet friends, Badr and Anis, with a photo for nearly every step. '),
      text('Suitable for beginners', ['bold']),
      text(' and experienced makers, and lovely as '),
      text('nursery decor', ['italic']),
      text(' or a handmade gift.'),
    ],
    materials: [
      'Cotton yarn: yellow, orange, green, blue, white, red',
      'Safety eyes, 7 mm',
      'Crochet hook, 2.2 mm',
      'Fibre fill, clear glue, blush for cheeks',
    ],
    abbreviationsTitle: 'Abbreviations',
    tableHeader: ['Abbreviation', 'Meaning'],
    abbreviations: [
      ['sc', 'single crochet'],
      ['inc', 'increase'],
      ['dec', 'decrease'],
      ['sl st', 'slip stitch'],
      ['MR', 'magic ring'],
    ],
    headTitle: 'Anis: the head',
    yarnTitle: 'Orange yarn',
    rows: [
      [
        text('R1: ', ['bold']),
        text('6 sc', ['stitch']),
        text(' in a magic ring '),
        text('(6)', ['stitch']),
      ],
      [
        text('R2: ', ['bold']),
        text('inc', ['stitch']),
        text(' in every stitch '),
        text('(12)', ['stitch']),
      ],
      [
        text('R3: ', ['bold']),
        text('(sc, inc) ×6', ['stitch']),
        text(' '),
        text('(18)', ['stitch']),
      ],
      [
        text('R4: ', ['bold']),
        text('(2 sc, inc) ×6', ['stitch']),
        text(' '),
        text('(24)', ['stitch']),
      ],
      [
        text('R5: ', ['bold']),
        text('sc, inc, (3 sc, inc) ×5, 2 sc', ['stitch']),
        text(' '),
        text('(30)', ['stitch']),
      ],
    ],
    important:
      'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them. Make sure the eyes are centred and the increases fall at the sides.',
    tip: 'Mark the first stitch of every round with a stitch marker so you never lose count.',
    warning: 'Stuff the head firmly before closing; safety eyes cannot be removed once fixed.',
    bodyTitle: 'Anis: body and legs',
    body: 'Change to the striped colours and work the jumper in rounds, switching yarn every two rows. Carry the unused yarn inside the work to keep the inside tidy.',
    colourAlt: 'Close-up of crochet stripes in red, blue, yellow and cream',
    colourCaption: 'Carry the yarn along the inside of the stripe.',
    earsTitle: 'Anis: ears and nose',
    ears: 'Work the ears in the same orange yarn, then flatten and sew them to either side of the head at round 12. The nose is a small oval in red, stuffed lightly and sewn between the eyes.',
    earsAlt: 'Two small orange crochet circles ready to be sewn on as ears',
    earsCaption: 'Ears: two small circles worked in the same yarn.',
    source: [
      text('Published on '),
      link('arabamigurumi.com'),
      text(
        '. Pattern text and photographs belong to the publisher. Your highlights and notes stay on your account and never change this article.',
      ),
    ],
  },
  ar: {
    materialsTitle: 'المواد والأدوات',
    intro: [
      text('صديقان صغيران من الكروشيه، بدر وأنيس، مع صورة لكل خطوة تقريبًا. '),
      text('مناسب للمبتدئات', ['bold']),
      text(' وللمحترفات، ورائع كـ'),
      text('زينة لغرفة الأطفال', ['italic']),
      text(' أو كهدية يدوية.'),
    ],
    materials: [
      'خيط قطن: أصفر وبرتقالي وأخضر وأزرق وأبيض وأحمر',
      'عينان أمان مقاس 7 مم',
      'إبرة كروشيه مقاس 2.2 مم',
      'حشو ألياف وغراء شفاف وأحمر خدود',
    ],
    abbreviationsTitle: 'الاختصارات',
    tableHeader: ['الاختصار', 'المعنى'],
    abbreviations: [
      ['sc', 'عمود واحد'],
      ['inc', 'زيادة'],
      ['dec', 'نقصان'],
      ['sl st', 'غرزة وصل'],
      ['MR', 'حلقة سحرية'],
    ],
    headTitle: 'أنيس: الرأس',
    yarnTitle: 'الخيط البرتقالي',
    rows: [
      [
        text('الجولة 1: ', ['bold']),
        text('6 sc', ['stitch']),
        text(' في حلقة سحرية '),
        text('(6)', ['stitch']),
      ],
      [
        text('الجولة 2: ', ['bold']),
        text('inc', ['stitch']),
        text(' في كل غرزة '),
        text('(12)', ['stitch']),
      ],
      [
        text('الجولة 3: ', ['bold']),
        text('(sc, inc) ×6', ['stitch']),
        text(' '),
        text('(18)', ['stitch']),
      ],
      [
        text('الجولة 4: ', ['bold']),
        text('(2 sc, inc) ×6', ['stitch']),
        text(' '),
        text('(24)', ['stitch']),
      ],
      [
        text('الجولة 5: ', ['bold']),
        text('sc, inc, (3 sc, inc) ×5, 2 sc', ['stitch']),
        text(' '),
        text('(30)', ['stitch']),
      ],
    ],
    important:
      'ضعي عيني الأمان بين الجولتين 11 و12 مع ترك 4 غرز بينهما. تأكدي أنهما في المنتصف وأن الزيادات على الجانبين.',
    tip: 'ضعي علامة غرزة على أول غرزة في كل جولة حتى لا يضيع العدّ.',
    warning: 'احشي الرأس جيدًا قبل الإغلاق، فلا يمكن إزالة عيني الأمان بعد تثبيتهما.',
    bodyTitle: 'أنيس: الجسم والساقان',
    body: 'غيّري إلى الألوان المخططة واعملي الجاكيت في جولات مع تبديل الخيط كل صفين. مرّري الخيط غير المستخدم داخل العمل ليبقى الداخل مرتبًا.',
    colourAlt: 'لقطة قريبة لخطوط كروشيه بالأحمر والأزرق والأصفر والكريمي',
    colourCaption: 'مرّري الخيط على امتداد الداخل.',
    earsTitle: 'أنيس: الأذنان والأنف',
    ears: 'اعملي الأذنين بنفس الخيط البرتقالي ثم سطّحيهما وخيطيهما على جانبي الرأس عند الجولة 12. الأنف شكل بيضاوي صغير أحمر، يُحشى حشوًا خفيفًا ويُخاط بين العينين.',
    earsAlt: 'دائرتان صغيرتان من الكروشيه البرتقالي جاهزتان للخياطة كأذنين',
    earsCaption: 'الأذنان: دائرتان صغيرتان بنفس الخيط.',
    source: [
      text('نُشر الباترون على '),
      link('arabamigurumi.com'),
      text('. حقوق النص والصور لأصحابها، وتبقى ملاحظاتك وتظليلاتك في حسابك ولا تغيّر المقال.'),
    ],
  },
};

type TableRow = TableNode['content'][number];
type TableCell = TableRow['content'][number];

function cell(slug: string, content: string, header: boolean, stitch: boolean): TableCell {
  return {
    type: header ? 'tableHeader' : 'tableCell',
    attrs: { id: blockId(`${slug}_c`) },
    content: [paragraph(slug, stitch ? [text(content, ['stitch'])] : content)],
  };
}

function buildBlocks(locale: LocaleCode): BlockNode[] {
  const c = COPY[locale];
  const rows = [
    {
      type: 'tableRow' as const,
      attrs: { id: blockId('tbl_r0') },
      content: [
        cell('tbl_h0', c.tableHeader[0], true, false),
        cell('tbl_h1', c.tableHeader[1], true, false),
      ],
    },
    ...c.abbreviations.map(([short, meaning], index) => ({
      type: 'tableRow' as const,
      attrs: { id: blockId(`tbl_r${index + 1}`) },
      content: [
        cell(`tbl_a${index}`, short, false, true),
        cell(`tbl_m${index}`, meaning, false, false),
      ],
    })),
  ];

  return [
    heading('h_materials', 2, c.materialsTitle),
    paragraph('p_intro', c.intro),
    {
      type: 'bulletList',
      attrs: { id: blockId('ul_materials') },
      content: c.materials.map((item, index) => listItem(`mat_${index}`, item)),
    },
    heading('h_abbr', 2, c.abbreviationsTitle),
    { type: 'table', attrs: { id: blockId('tbl_abbr') }, content: rows },
    heading('h_head', 2, c.headTitle),
    heading('h_yarn', 3, c.yarnTitle),
    {
      type: 'orderedList',
      attrs: { id: blockId('ol_rows') },
      content: c.rows.map((row, index) => listItem(`row_${index}`, row)),
    },
    {
      type: 'callout',
      attrs: { id: blockId('co_important'), variant: 'important' },
      content: [paragraph('co_imp_p', c.important)],
    },
    {
      type: 'callout',
      attrs: { id: blockId('co_tip'), variant: 'tip' },
      content: [paragraph('co_tip_p', c.tip)],
    },
    {
      type: 'callout',
      attrs: { id: blockId('co_warning'), variant: 'warning' },
      content: [paragraph('co_warn_p', c.warning)],
    },
    heading('h_ears', 2, c.earsTitle),
    paragraph('p_ears', c.ears),
    {
      type: 'image',
      attrs: {
        id: blockId('img_ears'),
        mediaId: IMAGE_EARS_ID,
        alt: c.earsAlt,
        caption: c.earsCaption,
      },
    },
    heading('h_body', 2, c.bodyTitle),
    paragraph('p_body', c.body),
    {
      type: 'image',
      attrs: {
        id: blockId('img_step'),
        mediaId: IMAGE_STEP_ID,
        alt: c.colourAlt,
        caption: c.colourCaption,
      },
    },
    paragraph('p_source', c.source),
  ];
}

export function sampleArticle(locale: LocaleCode): ArticleDocument {
  return article(buildBlocks(locale), 3);
}

export interface AnnotationSpec {
  id: string;
  kind: 'highlight' | 'note';
  color: HighlightColorName;
  slug: string;
  /** Exact text to mark, in both languages. */
  phrase: Record<LocaleCode, string>;
}

export const ANNOTATION_SPECS: readonly AnnotationSpec[] = [
  {
    id: 'a-yellow',
    kind: 'highlight',
    color: 'yellow',
    slug: 'p_intro',
    phrase: { en: 'a photo for nearly every step', ar: 'صورة لكل خطوة تقريبًا' },
  },
  {
    id: 'a-pink',
    kind: 'highlight',
    color: 'pink',
    slug: 'mat_1',
    phrase: { en: 'Safety eyes', ar: 'عينان أمان' },
  },
  {
    id: 'a-green',
    kind: 'highlight',
    color: 'green',
    slug: 'co_imp_p',
    phrase: { en: 'leaving 4 stitches between them', ar: 'مع ترك 4 غرز بينهما' },
  },
  {
    id: 'a-blue',
    kind: 'highlight',
    color: 'blue',
    slug: 'p_ears',
    phrase: { en: 'flatten and sew them', ar: 'سطّحيهما وخيطيهما' },
  },
  {
    id: 'a-lilac',
    kind: 'highlight',
    color: 'lilac',
    slug: 'co_tip_p',
    phrase: { en: 'stitch marker', ar: 'علامة غرزة' },
  },
  {
    id: 'n-yellow',
    kind: 'note',
    color: 'yellow',
    slug: 'mat_0',
    phrase: { en: 'Cotton yarn', ar: 'خيط قطن' },
  },
  {
    id: 'n-lilac',
    kind: 'note',
    color: 'lilac',
    slug: 'co_warn_p',
    phrase: { en: 'Stuff the head firmly', ar: 'احشي الرأس جيدًا' },
  },
];

/** Resolves each spec to UTF-16 offsets in its block, the same way the reader resolves stored anchors. */
export function sampleAnnotations(doc: ArticleDocument, locale: LocaleCode): RenderedAnnotation[] {
  const blocks = listTextBlocks(doc);
  const out: RenderedAnnotation[] = [];
  for (const spec of ANNOTATION_SPECS) {
    const block = blocks.find((entry) => entry.id === blockId(spec.slug));
    if (!block) continue;
    const phrase = spec.phrase[locale];
    const start = blockText(block.node).indexOf(phrase);
    if (start < 0) continue;
    out.push({
      id: spec.id,
      kind: spec.kind,
      blockId: block.id,
      start,
      end: start + phrase.length,
      color: spec.color,
    });
  }
  return out;
}

/**
 * Media for the two inline images. The files live in the git-ignored `assets-private/` folder.
 * With `missing` the URLs point at files that do not exist, which shows the labelled fallback of a fresh clone.
 */
export function sampleMedia(missing: boolean): Record<string, MediaRef> {
  const base = missing ? '/photos/missing' : '/photos';
  const file = (name: string, fallback: string): string =>
    missing ? `${base}-${fallback}.jpg` : `${base}/${name}`;
  return {
    [IMAGE_STEP_ID]: {
      id: IMAGE_STEP_ID,
      width: 730,
      height: 730,
      variants: [{ width: 730, url: file('step-colorwork.jpg', 'colour') }],
      placeholder: null,
      altText: { en: COPY.en.colourAlt, ar: COPY.ar.colourAlt },
    },
    [IMAGE_EARS_ID]: {
      id: IMAGE_EARS_ID,
      width: 730,
      height: 730,
      variants: [{ width: 730, url: file('step-1.jpg', 'ears') }],
      placeholder: null,
      altText: { en: COPY.en.earsAlt, ar: COPY.ar.earsAlt },
    },
  };
}
