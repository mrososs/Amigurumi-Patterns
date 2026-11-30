import type { AdPlacement } from '@amigurumi/contracts';
import type { Broadcast } from '../contract-types.ts';
import type { StoredAdmin } from '../db.ts';
import { AD_BASE, BROADCAST_BASE, MOCK_IDS, uuid } from '../ids.ts';
import { MOCK_CREDENTIALS } from './readers.ts';
import { patternIdOf, designIndexOf } from './patterns.ts';
import { daysAgo } from './time.ts';

export function buildAdmins(): StoredAdmin[] {
  const { owner, editor, analyst } = MOCK_CREDENTIALS.admins;
  return [
    {
      id: MOCK_IDS.owner,
      email: owner.email,
      password: owner.password,
      displayName: 'Dina Owner',
      role: 'owner',
      status: 'active',
      lastLoginAt: daysAgo(0, 5),
      createdAt: daysAgo(200),
    },
    {
      id: MOCK_IDS.editor,
      email: editor.email,
      password: editor.password,
      displayName: 'Eman Editor',
      role: 'editor',
      status: 'active',
      lastLoginAt: daysAgo(1, 3),
      createdAt: daysAgo(150),
    },
    {
      id: MOCK_IDS.analyst,
      email: analyst.email,
      password: analyst.password,
      displayName: 'Ali Analyst',
      role: 'analyst',
      status: 'active',
      lastLoginAt: daysAgo(4),
      createdAt: daysAgo(90),
    },
  ];
}

export function buildBroadcasts(): Broadcast[] {
  const ellie = patternIdOf(designIndexOf('ellie-elephant'), 'ar');
  const lumi = patternIdOf(designIndexOf('lumi-baby-doll'), 'ar');
  return [
    {
      id: uuid(BROADCAST_BASE),
      title: 'باترون جديد: فيلة إيلي',
      body: 'وصل باترون فيلة إيلي بأذنين كبيرتين وخرطوم طويل. اقرئيه الآن.',
      audience: 'ar',
      patternId: ellie,
      status: 'sent',
      scheduledFor: null,
      sentAt: daysAgo(2, 1),
      createdAt: daysAgo(2, 4),
    },
    {
      id: uuid(BROADCAST_BASE + 1),
      title: 'New pattern: Lumi, the Baby Doll',
      body: 'A soft baby doll with an embroidered face is now in the library.',
      audience: 'en',
      patternId: patternIdOf(designIndexOf('lumi-baby-doll'), 'en'),
      status: 'sent',
      scheduledFor: null,
      sentAt: daysAgo(3, 2),
      createdAt: daysAgo(3, 6),
    },
    {
      id: uuid(BROADCAST_BASE + 2),
      title: 'مساء الكروشيه',
      body: 'شاركينا صور أعمالك هذا الأسبوع وسنختار أجمل قطعة.',
      audience: 'all',
      patternId: null,
      status: 'scheduled',
      scheduledFor: daysAgo(-2),
      sentAt: null,
      createdAt: daysAgo(1),
    },
    {
      id: uuid(BROADCAST_BASE + 3),
      title: 'Draft: winter headbands',
      body: 'Winter headband patterns arrive next week. Cable texture, warm yarn.',
      audience: 'all',
      patternId: null,
      status: 'draft',
      scheduledFor: null,
      sentAt: null,
      createdAt: daysAgo(0, 6),
    },
    {
      id: uuid(BROADCAST_BASE + 4),
      title: 'تذكير قديم',
      body: 'أُلغي هذا الإشعار قبل إرساله.',
      audience: 'ar',
      patternId: lumi,
      status: 'cancelled',
      scheduledFor: daysAgo(10),
      sentAt: null,
      createdAt: daysAgo(12),
    },
  ];
}

/** Google's published AdMob sample unit ids: safe to commit, never serve real ads. */
const GOOGLE_TEST_BANNER = 'ca-app-pub-3940256099942544/6300978111';
const GOOGLE_TEST_NATIVE = 'ca-app-pub-3940256099942544/2247696110';

export function buildAdPlacements(): AdPlacement[] {
  return [
    {
      id: uuid(AD_BASE),
      slot: 'home-between-sections',
      provider: 'admob',
      format: 'banner',
      adUnitId: GOOGLE_TEST_BANNER,
      testMode: true,
      enabled: true,
      everyNth: null,
      reservedHeight: 100,
      updatedAt: daysAgo(14),
    },
    {
      id: uuid(AD_BASE + 1),
      slot: 'explore-grid',
      provider: 'admob',
      format: 'native',
      adUnitId: GOOGLE_TEST_NATIVE,
      testMode: true,
      enabled: true,
      everyNth: 6,
      reservedHeight: 250,
      updatedAt: daysAgo(14),
    },
    {
      id: uuid(AD_BASE + 2),
      slot: 'reader-between-sections',
      provider: 'admob',
      format: 'banner',
      adUnitId: GOOGLE_TEST_BANNER,
      testMode: true,
      enabled: false,
      everyNth: null,
      reservedHeight: 100,
      updatedAt: daysAgo(7),
    },
  ];
}
