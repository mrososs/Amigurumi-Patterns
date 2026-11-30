import { createAnchor, listTextBlocks, type Anchor } from '@amigurumi/article-schema';
import type {
  Favorite,
  Highlight,
  Notification,
  ReadingProgress,
  Reminder,
  StickyNote,
} from '@amigurumi/contracts';
import type { Owned } from '../db.ts';
import { ANNOTATION_BASE, MOCK_IDS, uuid } from '../ids.ts';
import { designIndexOf, patternIdOf, type StoredPattern } from './patterns.ts';
import { daysAgo } from './time.ts';

const DEMO = MOCK_IDS.demoUser;

/** Anchor for the first text block containing `quote`. Throws so a stale fixture fails loudly in tests. */
export function anchorFor(pattern: StoredPattern, quote: string): Anchor {
  const entry = listTextBlocks(pattern.article).find((b) => b.text.includes(quote));
  if (!entry) throw new Error(`Fixture quote not found in ${pattern.slug}: ${quote}`);
  const start = entry.text.indexOf(quote);
  const anchor = createAnchor(pattern.article, entry.id, start, start + quote.length);
  if (!anchor) throw new Error(`Cannot anchor "${quote}" in ${pattern.slug}`);
  return anchor;
}

export interface DemoReaderData {
  favorites: Owned<Favorite>[];
  progress: Owned<ReadingProgress>[];
  highlights: Owned<Highlight>[];
  notes: Owned<StickyNote>[];
  reminders: Owned<Reminder>[];
  notifications: Owned<Notification>[];
}

/** The demo reader's private library. Everything here is private to that reader and never reachable from admin routes. */
export function buildDemoReaderData(patterns: StoredPattern[]): DemoReaderData {
  const find = (key: string, locale: 'ar' | 'en'): StoredPattern => {
    const id = patternIdOf(designIndexOf(key), locale);
    const found = patterns.find((p) => p.id === id);
    if (!found) throw new Error(`Missing fixture pattern ${key}/${locale}`);
    return found;
  };
  const ellie = find('ellie-elephant', 'ar');
  const bunny = find('sweet-bunny', 'ar');
  const lumi = find('lumi-baby-doll', 'ar');
  const dollHat = find('doll-in-yellow-hat', 'ar');
  const bear = find('honey-bear-rattle', 'ar');
  const chick = find('chick-in-a-bonnet', 'ar');
  const brooch = find('little-flower-brooch', 'ar');
  const basket = find('everyday-round-basket', 'ar');
  const roosterEn = find('cozy-rooster', 'en');

  const fav = (p: StoredPattern, days: number): Owned<Favorite> => ({
    userId: DEMO,
    patternId: p.id,
    createdAt: daysAgo(days),
  });
  const favorites = [
    fav(ellie, 1),
    fav(bunny, 4),
    fav(lumi, 6),
    fav(bear, 9),
    fav(basket, 13),
    fav(roosterEn, 15),
  ];

  const blockAt = (p: StoredPattern, ratio: number): string | null => {
    const blocks = listTextBlocks(p.article);
    return blocks[Math.min(blocks.length - 1, Math.floor(blocks.length * ratio))]?.id ?? null;
  };
  const prog = (
    p: StoredPattern,
    ratio: number,
    days: number,
    completed = false,
  ): Owned<ReadingProgress> => ({
    userId: DEMO,
    patternId: p.id,
    scrollRatio: ratio,
    blockId: blockAt(p, ratio),
    articleRevision: p.article.revision,
    completedAt: completed ? daysAgo(days, 1) : null,
    lastReadAt: daysAgo(days),
  });
  const progress = [
    prog(ellie, 0.42, 0, false),
    prog(bunny, 0.8, 2),
    prog(dollHat, 0.15, 5),
    prog(lumi, 0.3, 7),
    prog(bear, 1, 5, true),
    prog(chick, 1, 12, true),
    prog(brooch, 1, 20, true),
  ];

  const hl = (
    n: number,
    p: StoredPattern,
    quote: string,
    color: Highlight['color'],
    days: number,
  ): Owned<Highlight> => ({
    id: uuid(ANNOTATION_BASE + n),
    userId: DEMO,
    patternId: p.id,
    anchor: anchorFor(p, quote),
    color,
    createdAt: daysAgo(days),
  });
  const highlights = [
    hl(1, ellie, 'فيلة هادئة بحجم الحضن', 'yellow', 3),
    hl(2, ellie, 'اقرئي المقال كاملاً قبل أن تبدئي', 'pink', 3),
    hl(3, bunny, 'الحلقة السحرية والزيادة والإنقاص', 'green', 6),
    hl(4, roosterEn, 'worked as one round body', 'blue', 8),
  ];

  const note = (
    n: number,
    p: StoredPattern,
    quote: string,
    body: string,
    color: StickyNote['color'],
    days: number,
  ): Owned<StickyNote> => ({
    id: uuid(ANNOTATION_BASE + 100 + n),
    userId: DEMO,
    patternId: p.id,
    anchor: anchorFor(p, quote),
    body,
    color,
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days),
  });
  const notes = [
    note(
      1,
      ellie,
      'إيلي فيلة هادئة',
      'أحتاج خيطاً رمادياً مزرقاً من القطن، أطلبه من المتجر.',
      'yellow',
      3,
    ),
    note(2, ellie, 'الخرطوم', 'أجعل الخرطوم أطول بدورتين لتبدو أكثر لطفاً.', 'lilac', 2),
    note(
      3,
      bunny,
      'لا تقلقي إن بدت الدورات الأولى صغيرة',
      'هذه الجملة طمأنتني عندما بدأت.',
      'green',
      5,
    ),
    note(4, lumi, 'وجهها مطرّز', 'التطريز بخيط أسود رفيع وغرز قصيرة.', 'pink', 6),
  ];

  const reminder = (
    n: number,
    data: Omit<Reminder, 'id' | 'createdAt'>,
    days: number,
  ): Owned<Reminder> => ({ id: uuid(900 + n), userId: DEMO, createdAt: daysAgo(days), ...data });
  const reminders = [
    reminder(
      1,
      {
        patternId: null,
        title: 'وقت الكروشيه',
        time: '20:00',
        repeat: 'daily',
        weekdays: [],
        date: null,
        timezone: 'Asia/Riyadh',
        enabled: true,
      },
      20,
    ),
    reminder(
      2,
      {
        patternId: ellie.id,
        title: 'أكمل فيلة إيلي',
        time: '18:30',
        repeat: 'weekly',
        weekdays: [5, 6],
        date: null,
        timezone: 'Asia/Riyadh',
        enabled: true,
      },
      4,
    ),
  ];

  const inbox = (
    n: number,
    kind: Notification['kind'],
    title: string,
    body: string,
    patternId: string | null,
    days: number,
    read: boolean,
  ): Owned<Notification> => ({
    id: uuid(800 + n),
    userId: DEMO,
    kind,
    title,
    body,
    patternId,
    readAt: read ? daysAgo(days, -1) : null,
    createdAt: daysAgo(days),
  });
  const notifications = [
    inbox(
      1,
      'new-pattern',
      'باترون جديد: فيلة إيلي',
      'وصل باترون فيلة إيلي بأذنين كبيرتين وخرطوم طويل.',
      ellie.id,
      2,
      false,
    ),
    inbox(2, 'reminder', 'وقت الكروشيه', 'خصصي عشر دقائق لقطعتك الحالية.', null, 1, false),
    inbox(
      3,
      'new-pattern',
      'باترون جديد: لومي الدمية الصغيرة',
      'دمية ناعمة بوجه مطرّز.',
      lumi.id,
      3,
      false,
    ),
    inbox(
      4,
      'announcement',
      'مرحباً بك',
      'شكراً لانضمامك. كل الباترونات في مقال واحد تقرئينه بسهولة.',
      null,
      59,
      true,
    ),
    inbox(5, 'system', 'تحديث التطبيق', 'أضفنا خيارات جديدة لحجم الخط والمسافات.', null, 30, true),
    inbox(
      6,
      'new-pattern',
      'باترون جديد: الأرنب اللطيف',
      'أول أميجورومي مناسبة للمبتدئات.',
      bunny.id,
      8,
      true,
    ),
    inbox(7, 'announcement', 'مساء الكروشيه', 'شاركينا صور أعمالك هذا الأسبوع.', null, 10, true),
    inbox(8, 'reminder', 'أكمل فيلة إيلي', 'ما زلتِ في منتصف الطريق.', ellie.id, 4, false),
  ];

  return { favorites, progress, highlights, notes, reminders, notifications };
}
