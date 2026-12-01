import type { ChecklistItem, NotebookNote, Reminder } from '@amigurumi/contracts';
import type { Owned } from '../db.ts';
import { MOCK_IDS, NOTEBOOK_BASE, uuid } from '../ids.ts';
import { FIXTURE_NOW, daysAgo } from './time.ts';

const DEMO = MOCK_IDS.demoUser;
const DAY = 24 * 60 * 60 * 1000;

/** Calendar date (`YYYY-MM-DD`) `days` after the fixture clock. */
function dateIn(days: number): string {
  return new Date(Date.parse(FIXTURE_NOW) + days * DAY).toISOString().slice(0, 10);
}

let itemCounter = 0;
function item(text: string, done = false, quantity: string | null = null): ChecklistItem {
  itemCounter += 1;
  return { id: uuid(NOTEBOOK_BASE + 100 + itemCounter), text, done, quantity };
}

export interface DemoNotebookData {
  notebookNotes: Owned<NotebookNote>[];
  reminders: Owned<Reminder>[];
}

type NoteSeed = Pick<NotebookNote, 'type' | 'title'> & Partial<NotebookNote>;

/**
 * The demo reader's notebook: realistic, bilingual, private. Covers every state the UI shows: a delivery note with a due
 * date and reminder, a partly done shopping list, a tools checklist, ideas, a pinned note, a completed note and an
 * archived note. Mock data only: it is NOT live persistence.
 */
export function buildDemoNotebook(): DemoNotebookData {
  itemCounter = 0;
  const make = (n: number, daysOld: number, seed: NoteSeed): Owned<NotebookNote> => ({
    id: uuid(NOTEBOOK_BASE + n),
    userId: DEMO,
    body: '',
    items: [],
    customerName: null,
    category: 'general',
    color: 'default',
    pinned: false,
    dueDate: null,
    reminder: null,
    completed: false,
    completedAt: null,
    archivedAt: null,
    createdAt: daysAgo(daysOld + 2),
    updatedAt: daysAgo(daysOld),
    ...seed,
  });

  const notebookNotes: Owned<NotebookNote>[] = [
    make(1, 0, {
      type: 'delivery',
      title: 'تسليم دمية لومي لسارة',
      body: 'الدمية بفستان أخضر فاتح. تغليف هدية مع بطاقة صغيرة.',
      customerName: 'سارة العتيبي',
      category: 'deliveries',
      color: 'pink',
      pinned: true,
      dueDate: dateIn(3),
      reminder: { date: dateIn(2), time: '18:00', timezone: 'Asia/Riyadh' },
    }),
    make(2, 1, {
      type: 'shopping',
      title: 'مشتريات هذا الأسبوع',
      category: 'shopping',
      color: 'green',
      items: [
        item('خيط قطن رمادي مزرق', true, '3 كبب'),
        item('عيون أمان', false, '8 ملم، 10 قطع'),
        item('حشوة ألياف', false, 'كيس واحد'),
        item('إبرة تطريز', true, null),
        item('خيط أسود رفيع للوجه', false, null),
      ],
    }),
    make(3, 3, {
      type: 'checklist',
      title: 'أدوات الحقيبة',
      category: 'tools',
      color: 'blue',
      items: [
        item('خطاف 3 ملم', true),
        item('خطاف 4 ملم', true),
        item('علامات الغرز', false),
        item('مقص صغير', false),
        item('دبابيس تثبيت', false),
      ],
    }),
    make(4, 5, {
      type: 'note',
      title: 'أفكار للبازار',
      body: 'سلاسل مفاتيح بأشكال حيوانات صغيرة، بروشات زهور، وسلال هدايا صغيرة. أجرّب الألوان الباستيل.',
      category: 'ideas',
      color: 'lilac',
    }),
    make(5, 2, {
      type: 'note',
      title: 'مقاسات مهمة',
      body: 'رأس الدمية 22 سم، الجسم 18 سم. خطاف 3 ملم مع خيط قطن متوسط.',
      category: 'general',
      color: 'yellow',
      pinned: true,
    }),
    make(6, 20, {
      type: 'delivery',
      title: 'طلب أرنب لمريم',
      body: 'تم التسليم والدفع.',
      customerName: 'مريم الحربي',
      category: 'orders',
      color: 'default',
      dueDate: dateIn(-12),
      completed: true,
      completedAt: daysAgo(14),
      archivedAt: daysAgo(10),
    }),
    make(7, 8, {
      type: 'checklist',
      title: 'تحضير بازار الشتاء',
      category: 'general',
      color: 'yellow',
      items: [item('تصوير القطع', true), item('كتابة الأسعار', true), item('تجهيز الأكياس', true)],
      completed: true,
      completedAt: daysAgo(8),
    }),
    make(8, 1, {
      type: 'delivery',
      title: 'Order: 3 mini bunnies for Hannah',
      body: 'Cream, pink and grey. Gift tags in English.',
      customerName: 'Hannah Cole',
      category: 'orders',
      color: 'blue',
      dueDate: dateIn(10),
    }),
  ];

  const delivery = notebookNotes[0];
  const reminders: Owned<Reminder>[] = [];
  if (delivery?.reminder) {
    reminders.push({
      id: MOCK_IDS.demoNotebookReminder,
      userId: DEMO,
      patternId: null,
      title: delivery.title,
      time: delivery.reminder.time,
      repeat: 'once',
      weekdays: [],
      date: delivery.reminder.date,
      timezone: delivery.reminder.timezone,
      enabled: true,
      notebookNoteId: delivery.id,
      createdAt: delivery.createdAt,
    });
  }
  return { notebookNotes, reminders };
}
