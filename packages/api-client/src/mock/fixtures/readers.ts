import type { User } from '@amigurumi/contracts';
import { MOCK_IDS, USER_BASE, uuid } from '../ids.ts';
import { daysAgo } from './time.ts';

type UserStatus = User['status'];

export interface StoredUser {
  id: string;
  email: string;
  /** Plain text on purpose: this is an in-memory prototype, never a real credential store. */
  password: string;
  displayName: string;
  avatarMediaId: string | null;
  locale: 'ar' | 'en';
  status: UserStatus;
  emailVerifiedAt: string | null;
  createdAt: string;
  lastActiveAt: string | null;
  /** Aggregate shown in the admin table for readers without seeded progress rows. */
  completedBase: number;
}

/**
 * Credentials of the seeded prototype accounts. UIs and tests may show these in a clearly labelled
 * "prototype" hint. They never work against a real API.
 */
export const MOCK_CREDENTIALS = {
  reader: { email: 'demo@amigurumi.test', password: 'demo-password-1' },
  admins: {
    owner: { email: 'owner@amigurumi.test', password: 'admin-password-1' },
    editor: { email: 'editor@amigurumi.test', password: 'admin-password-1' },
    analyst: { email: 'analyst@amigurumi.test', password: 'admin-password-1' },
  },
  /** A reset token that always works for the demo reader in mock mode (`resetPassword`). */
  resetToken: 'mock-reset-token-for-the-demo-reader-0001',
} as const;

const PEOPLE: readonly [name: string, email: string, locale: 'ar' | 'en'][] = [
  ['سلمى العلي', 'salma.alali@example.test', 'ar'],
  ['Hannah Cole', 'hannah.cole@example.test', 'en'],
  ['نورة القحطاني', 'noura.q@example.test', 'ar'],
  ['Priya Nair', 'priya.nair@example.test', 'en'],
  ['هدى الشمري', 'huda.shammari@example.test', 'ar'],
  ['Marta Kowalska', 'marta.k@example.test', 'en'],
  ['ريم الحربي', 'reem.harbi@example.test', 'ar'],
  ['Emily Brandt', 'emily.brandt@example.test', 'en'],
  ['لجين العتيبي', 'lujain.o@example.test', 'ar'],
  ['Sofia Marin', 'sofia.marin@example.test', 'en'],
  ['أمل الزهراني', 'amal.z@example.test', 'ar'],
  ['Jade Okafor', 'jade.okafor@example.test', 'en'],
  ['دانة السبيعي', 'dana.s@example.test', 'ar'],
  ['Chloe Martin', 'chloe.martin@example.test', 'en'],
  ['مها الدوسري', 'maha.d@example.test', 'ar'],
  ['Ingrid Larsen', 'ingrid.l@example.test', 'en'],
  ['شهد المطيري', 'shahad.m@example.test', 'ar'],
  ['Tess Whitman', 'tess.w@example.test', 'en'],
  ['جود الغامدي', 'jood.g@example.test', 'ar'],
  ['Amara Diallo', 'amara.d@example.test', 'en'],
  ['وعد الشهري', 'waad.s@example.test', 'ar'],
  ['Lucia Ferreira', 'lucia.f@example.test', 'en'],
  ['بشرى الخالدي', 'bushra.k@example.test', 'ar'],
  ['Nina Petrova', 'nina.p@example.test', 'en'],
  ['غدير النعيمي', 'ghadeer.n@example.test', 'ar'],
];

const SUSPENDED = new Set([6, 18]);
const DELETED = new Set([22]);

export function buildUsers(): StoredUser[] {
  const demo: StoredUser = {
    id: MOCK_IDS.demoUser,
    email: MOCK_CREDENTIALS.reader.email,
    password: MOCK_CREDENTIALS.reader.password,
    displayName: 'ريم (حساب تجريبي)',
    avatarMediaId: null,
    locale: 'ar',
    status: 'active',
    emailVerifiedAt: daysAgo(59),
    createdAt: daysAgo(60),
    lastActiveAt: daysAgo(0, 2),
    completedBase: 0,
  };
  const others = PEOPLE.map(([displayName, email, locale], i): StoredUser => {
    const status: UserStatus = SUSPENDED.has(i)
      ? 'suspended'
      : DELETED.has(i)
        ? 'deleted'
        : 'active';
    return {
      id: uuid(USER_BASE + 1 + i),
      email,
      password: 'reader-password-1',
      displayName,
      avatarMediaId: null,
      locale,
      status,
      emailVerifiedAt: i % 5 === 4 ? null : daysAgo(20 + i * 9),
      createdAt: daysAgo(21 + i * 9),
      lastActiveAt: i === 11 ? null : daysAgo((i * 3) % 41, i % 7),
      completedBase: (i * 7) % 9,
    };
  });
  return [demo, ...others];
}
