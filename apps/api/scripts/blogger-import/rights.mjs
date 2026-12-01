/**
 * Rights screening and taxonomy mapping for the Blogger importer.
 *
 * Outcome per post:
 *   publish  no third-party signal found. Imported with licence `pending-confirmation` (the client has not yet confirmed in
 *            writing) and published ONLY in non-production environments; production refuses unconfirmed licences.
 *   draft    unresolved rights (a trademarked or licensed character). Imported unpublished, licence `licence-check`.
 *   exclude  an explicit third-party credit, a paid/for-sale signal, a translation of someone else's pattern, or an
 *            incomplete article. Not imported.
 *
 * The screen is TEXT based and deliberately conservative. It cannot see photographs: a watermark from another designer
 * is NOT detected automatically. Images are therefore always imported as `pending-confirmation`, the dry-run report lists
 * every cover so a person can look at them, and `--hold <url|slug>` keeps a post unpublished.
 */

const TRADEMARKS = [
  'anne shirley',
  'anne of green gables',
  'gilbert blythe',
  'ninja turtle',
  'teenage mutant',
  'grinch',
  'winnie',
  'pooh',
  'sesame',
  'peter pan',
  'monsters, inc',
  'monsters inc',
  'pippi',
  'goofy',
  'donald duck',
  'tinker bell',
  'nemo',
  'dory',
  'woody',
  'lightyear',
  'totoro',
  'naruto',
  'simba',
  'bambi',
  'dumbo',
  'elmo',
  'cookie monster',
  'mickey',
  'minnie',
  'disney',
  'frozen',
  'elsa',
  'olaf',
  'peppa',
  'paw patrol',
  'spider-man',
  'spiderman',
  'batman',
  'superman',
  'pikachu',
  'pokemon',
  'pokémon',
  'minion',
  'barbie',
  'hello kitty',
  'bluey',
  'mario',
  'sonic',
  'harry potter',
  'hogwarts',
  'lilo',
  'snoopy',
  'maya the bee',
  'marvel',
  'lol surprise',
  'baby shark',
  'cocomelon',
  'smurf',
  'النينجا',
  'آن شيرلي',
  'ان شيرلي',
  'غيلبرت',
  'غرينش',
  'ويني',
  'بوه',
  'سمبسون',
  'ميكي',
  'ميني ماوس',
  'ديزني',
  'السنافر',
  'سبونج بوب',
  'باتمان',
  'سبايدرمان',
  'بيكاتشو',
  'بوكيمون',
  'ماريو',
  'هاري بوتر',
  'النحلة مايا',
  'ماشا',
  'كوكو ميلون',
  'باربي',
  'سنوبي',
  'ليلو',
  'سيسمي',
  'إلمو',
];

const EXCLUDE_EN =
  /\b(designed by|design by|pattern by|credits?:|original (pattern|design(er)?)|translated (from|by)|with (the )?permission|used with permission|copyright|all rights reserved|etsy|buy (the|this|my)|purchase|paid pattern|ravelry store|for sale)\b|©/i;
const EXCLUDE_AR =
  /(تصميم\s+(الفنانة|المصممة|الأصلي)|حقوق\s+(الطبع|النشر)|المصدر الأصلي|ترجمة\s+(باترون|الباترون)|بإذن من|للبيع|شراء الباترون)|©/;

const has = (text, needle) => text.includes(needle.toLowerCase());

export function assessRights({ title, text, imageCount, locale }) {
  const haystack = `${title}\n${text}`.toLowerCase();
  const reasons = [];
  const excluded = (locale === 'ar' ? EXCLUDE_AR : EXCLUDE_EN).exec(`${title}\n${text}`);
  if (excluded)
    return {
      status: 'exclude',
      reasons: [`third-party credit / paid signal: "${excluded[0].slice(0, 40)}"`],
    };
  if (text.trim().length < 600)
    return { status: 'exclude', reasons: ['article too short to be a complete pattern'] };
  if (imageCount < 2) return { status: 'exclude', reasons: ['fewer than 2 photographs'] };
  const hit = TRADEMARKS.find((t) => has(haystack, t));
  if (hit) reasons.push(`trademarked or licensed character: "${hit}"`);
  return reasons.length
    ? { status: 'draft', reasons }
    : { status: 'publish', reasons: ['no third-party signal in the text'] };
}

// ── taxonomy ─────────────────────────────────────────────────────────────

/** Categories in priority order (the first matching label decides the primary category). */
export const CATEGORIES = [
  {
    key: 'animals',
    ar: 'حيوانات',
    en: 'Animals',
    labels: ['دمى اميجرومي حيوانات', 'Animal Amigurumi'],
  },
  {
    key: 'baby',
    ar: 'للمواليد',
    en: 'Baby',
    labels: ['دمى اميجرومي للمواليد', 'Baby Amigurumi Patterns'],
  },
  {
    key: 'characters',
    ar: 'شخصيات كرتونية',
    en: 'Characters',
    labels: ['شخصيات كرتونية اميجرومي', 'Character Crochet Patterns'],
  },
  {
    key: 'minis',
    ar: 'مصغرات وميداليات',
    en: 'Minis & keychains',
    labels: ['دمى اميجرومي مصغرات', 'ميداليات كروشية'],
  },
  { key: 'educational', ar: 'دمى تعليمية', en: 'Educational', labels: ['دمى تعليمية كروشيه'] },
  {
    key: 'girls',
    ar: 'دمى للبنات',
    en: 'Girls’ dolls',
    labels: ['دمى اميجرومي للبنات', 'Girls Dolls Patterns'],
  },
  {
    key: 'boys',
    ar: 'دمى للأولاد',
    en: 'Boys’ dolls',
    labels: ['دمى اميجرومي للاولاد', 'Boys Dolls Patterns'],
  },
];
export const FALLBACK_CATEGORY = { key: 'more', ar: 'متنوع', en: 'More patterns', labels: [] };

export const EXTRA_TAGS = [
  {
    key: 'christmas',
    ar: 'كريسماس',
    en: 'Christmas',
    test: /christmas|xmas|reindeer|gingerbread|grinch|santa|snowman|كريسماس|الميلاد|بابا نويل|رنة/i,
  },
];

export function categoryFor(labels) {
  for (const c of CATEGORIES) if (labels.some((l) => c.labels.includes(l))) return c;
  return FALLBACK_CATEGORY;
}

/** Other matching labels become tags (the primary category itself is not repeated). */
export function tagsFor(labels, primary, title) {
  const keys = new Set();
  for (const c of CATEGORIES)
    if (c.key !== primary.key && labels.some((l) => c.labels.includes(l))) keys.add(c.key);
  for (const t of EXTRA_TAGS) if (t.test.test(title)) keys.add(t.key);
  return [...keys];
}

export const tagDefinition = (key) => {
  const c = CATEGORIES.find((x) => x.key === key) ?? EXTRA_TAGS.find((x) => x.key === key);
  return c ? { slug: `tag-${c.key}`, ar: c.ar, en: c.en } : null;
};
