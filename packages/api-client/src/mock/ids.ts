/** Deterministic UUIDv7-shaped id. `uuid(1)` → `0197a1f0-0000-7000-8000-000000000001`. */
export function uuid(n: number): string {
  return `0197a1f0-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
}

/** Number ranges keep fixture ids readable: admins 1-9, users 1000+, categories 200+, tags 300+, media 400+. */
export const ADMIN_BASE = 1;
export const USER_BASE = 1000;
export const CATEGORY_BASE = 200;
export const TAG_BASE = 300;
export const MEDIA_BASE = 400;
export const PATTERN_BASE = 2000;
export const BROADCAST_BASE = 600;
export const AD_BASE = 700;
export const ANNOTATION_BASE = 5000;
/** Notebook notes 6001+, their checklist items 6101+, linked reminders 950+. */
export const NOTEBOOK_BASE = 6000;
/** Ids the mock generates at runtime start here, far above every fixture range. */
export const RUNTIME_BASE = 1_000_000;

export const MOCK_IDS = {
  owner: uuid(ADMIN_BASE),
  editor: uuid(ADMIN_BASE + 1),
  analyst: uuid(ADMIN_BASE + 2),
  demoUser: uuid(USER_BASE),
  /** Long (40+ blocks) published Arabic and English patterns for realistic reader scrolling. */
  longArabicPattern: uuid(PATTERN_BASE),
  longEnglishPattern: uuid(PATTERN_BASE + 1),
  /** Second long pair: Lumi, the Baby Doll (design index 4). */
  longDollArabicPattern: uuid(PATTERN_BASE + 8),
  longDollEnglishPattern: uuid(PATTERN_BASE + 9),
  /** Not published: an English draft, an Arabic scheduled pattern and an English archived one. */
  draftPattern: uuid(PATTERN_BASE + 29),
  scheduledPattern: uuid(PATTERN_BASE + 30),
  archivedPattern: uuid(PATTERN_BASE + 33),
  /** The demo reader's seeded private data (for UI tests). */
  demoHighlight: uuid(ANNOTATION_BASE + 1),
  demoNote: uuid(ANNOTATION_BASE + 101),
  /** The demo reader's notebook notes: a delivery (due date and linked reminder), a shopping list, an archived note. */
  demoNotebookDelivery: uuid(NOTEBOOK_BASE + 1),
  demoNotebookShopping: uuid(NOTEBOOK_BASE + 2),
  demoNotebookArchived: uuid(NOTEBOOK_BASE + 6),
  /** The reminder the server mirrored from the delivery note. */
  demoNotebookReminder: uuid(950),
} as const;
