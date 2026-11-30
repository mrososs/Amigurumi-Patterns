import type {
  AdPlacement,
  AdminUser,
  AnalyticsEvent,
  Favorite,
  Highlight,
  MediaAsset,
  Notification,
  ReadingPreferences,
  ReadingProgress,
  Reminder,
  StickyNote,
} from '@amigurumi/contracts';
import type { Broadcast, NotificationPreferences } from './contract-types.ts';
import { RUNTIME_BASE, uuid } from './ids.ts';
import { createSeed } from './fixtures/index.ts';
import type { StoredPattern } from './fixtures/patterns.ts';
import type { StoredUser } from './fixtures/readers.ts';
import type { StoredCategory, StoredTag } from './fixtures/taxonomy.ts';

export type { StoredPattern, StoredUser, StoredCategory, StoredTag };

/** A reader-private record. Always filtered by `userId` taken from the token, never from a request. */
export type Owned<T> = T & { userId: string };

export interface StoredAdmin extends AdminUser {
  /** Plain text on purpose: in-memory prototype only. */
  password: string;
}

export interface StoredSession {
  id: string;
  userId: string;
  familyId: string;
  deviceLabel: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface StoredAccessToken {
  sessionId: string;
  userId: string;
  /** Epoch ms. */
  expiresAt: number;
}

export interface StoredRefreshToken {
  sessionId: string;
  userId: string;
  familyId: string;
  used: boolean;
  expiresAt: number;
}

export interface PendingUpload {
  fileName: string;
  mimeType: MediaAsset['mimeType'];
  bytes: number;
  createdAt: string;
}

export interface AdminSessionState {
  id: string;
  adminId: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

/** Everything the in-memory API starts from. `createSeed()` builds the default; tests may edit a copy. */
export interface MockSeed {
  media: MediaAsset[];
  categories: StoredCategory[];
  tags: StoredTag[];
  patterns: StoredPattern[];
  users: StoredUser[];
  admins: StoredAdmin[];
  broadcasts: Broadcast[];
  adPlacements: AdPlacement[];
  favorites: Owned<Favorite>[];
  progress: Owned<ReadingProgress>[];
  highlights: Owned<Highlight>[];
  notes: Owned<StickyNote>[];
  reminders: Owned<Reminder>[];
  notifications: Owned<Notification>[];
  readingPrefs: Record<string, ReadingPreferences>;
  notificationPrefs: Record<string, NotificationPreferences>;
}

export interface MockDb {
  media: Map<string, MediaAsset>;
  categories: Map<string, StoredCategory>;
  tags: Map<string, StoredTag>;
  patterns: Map<string, StoredPattern>;
  users: Map<string, StoredUser>;
  admins: Map<string, StoredAdmin>;
  broadcasts: Map<string, Broadcast>;
  adPlacements: Map<string, AdPlacement>;

  sessions: Map<string, StoredSession>;
  accessTokens: Map<string, StoredAccessToken>;
  refreshTokens: Map<string, StoredRefreshToken>;
  resetTokens: Map<string, { userId: string; expiresAt: number; used: boolean }>;
  adminSession: AdminSessionState | null;

  favorites: Owned<Favorite>[];
  progress: Owned<ReadingProgress>[];
  highlights: Owned<Highlight>[];
  notes: Owned<StickyNote>[];
  reminders: Owned<Reminder>[];
  notifications: Owned<Notification>[];
  readingPrefs: Map<string, ReadingPreferences>;
  notificationPrefs: Map<string, NotificationPreferences>;
  devices: Map<string, { token: string; locale: 'ar' | 'en'; updatedAt: string }>;

  uploads: Map<string, PendingUpload>;
  /** Anonymous usage events received by `ingestAnalytics` (capped). */
  analyticsEvents: AnalyticsEvent[];

  /** Next fake token / id. Ids from here on are far above every fixture range. */
  nextId(): string;
  nextToken(): number;
}

const MAX_EVENTS = 2000;
export const MAX_ANALYTICS_EVENTS = MAX_EVENTS;

function byId<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, structuredClone(item)]));
}

/**
 * A fresh in-memory database. Every transport owns one, so state lives for the page session only.
 * Nothing here is ever written to localStorage, sessionStorage or IndexedDB.
 */
export function createMockDb(seed: MockSeed = createSeed()): MockDb {
  let idCounter = RUNTIME_BASE;
  let tokenCounter = 0;
  const copy = structuredClone(seed);
  return {
    media: byId(copy.media),
    categories: byId(copy.categories),
    tags: byId(copy.tags),
    patterns: byId(copy.patterns),
    users: byId(copy.users),
    admins: byId(copy.admins),
    broadcasts: byId(copy.broadcasts),
    adPlacements: byId(copy.adPlacements),
    sessions: new Map(),
    accessTokens: new Map(),
    refreshTokens: new Map(),
    resetTokens: new Map(),
    adminSession: null,
    favorites: copy.favorites,
    progress: copy.progress,
    highlights: copy.highlights,
    notes: copy.notes,
    reminders: copy.reminders,
    notifications: copy.notifications,
    readingPrefs: new Map(Object.entries(copy.readingPrefs)),
    notificationPrefs: new Map(Object.entries(copy.notificationPrefs)),
    devices: new Map(),
    uploads: new Map(),
    analyticsEvents: [],
    nextId() {
      idCounter += 1;
      return uuid(idCounter);
    },
    nextToken() {
      tokenCounter += 1;
      return tokenCounter;
    },
  };
}
