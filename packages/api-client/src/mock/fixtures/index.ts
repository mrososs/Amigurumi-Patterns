import type { MockSeed } from '../db.ts';
import { MOCK_IDS } from '../ids.ts';
import { buildAdPlacements, buildAdmins, buildBroadcasts } from './admin.ts';
import { buildPatterns } from './patterns.ts';
import { allPhotoKeys, buildMediaAsset } from './photos.ts';
import { buildDemoReaderData } from './reader-data.ts';
import { buildUsers } from './readers.ts';
import { buildCategories, buildTags } from './taxonomy.ts';
import { daysAgo } from './time.ts';

export { MOCK_CREDENTIALS } from './readers.ts';

/** The default dataset. Deterministic: two calls produce equal data. */
export function createSeed(): MockSeed {
  const patterns = buildPatterns();
  const users = buildUsers();
  const demo = buildDemoReaderData(patterns);
  const media = allPhotoKeys().map((key) => buildMediaAsset(key, daysAgo(40)));
  const defaultNotifications = { newPatterns: true, reminders: true, announcements: true };
  return {
    media,
    categories: buildCategories(),
    tags: buildTags(),
    patterns,
    users,
    admins: buildAdmins(),
    broadcasts: buildBroadcasts(),
    adPlacements: buildAdPlacements(),
    ...demo,
    readingPrefs: {
      [MOCK_IDS.demoUser]: {
        theme: 'sepia',
        fontSize: 20,
        lineSpacing: 'relaxed',
        updatedAt: daysAgo(10),
      },
    },
    notificationPrefs: {
      [MOCK_IDS.demoUser]: { ...defaultNotifications, reminders: true },
    },
  };
}
