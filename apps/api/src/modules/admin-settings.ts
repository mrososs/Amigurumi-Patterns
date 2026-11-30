import { and, eq, inArray } from 'drizzle-orm';
import { patterns } from '@amigurumi/database';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import { readSettings, writeSetting } from '../services/settings.ts';
import { validationFailed } from '../utils/errors.ts';

export const adminSettingsHandlers: HandlerMap = {
  async adminGetSettings({ db }) {
    return readSettings(db);
  },

  /** Owners only (enforced by the route table). */
  async adminUpdateSettings({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    if (body.minSupportedAppVersion !== undefined) {
      await writeSetting(db, 'minSupportedAppVersion', body.minSupportedAppVersion);
    }
    if (body.voiceReaderEnabled !== undefined) {
      await writeSetting(db, 'voiceReaderEnabled', body.voiceReaderEnabled);
    }
    await audit(c, adminId, 'settings.update', 'settings', null, {
      minSupportedAppVersion: body.minSupportedAppVersion ?? null,
      voiceReaderEnabled: body.voiceReaderEnabled ?? null,
    });
    return readSettings(db);
  },

  /** Editors and owners. Only PUBLISHED patterns can be featured, and the order given is the order shown. */
  async adminSetFeaturedPatterns({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    const ids = body.patternIds;
    if (ids.length > 0) {
      const published = await db
        .select({ id: patterns.id })
        .from(patterns)
        .where(and(inArray(patterns.id, ids), eq(patterns.status, 'published')));
      const ok = new Set(published.map((p) => p.id));
      const bad = ids.filter((id) => !ok.has(id));
      if (bad.length > 0) {
        throw validationFailed(
          'Only published patterns can be featured',
          bad.map((id) => ({ path: 'patternIds', message: id })),
        );
      }
    }
    await writeSetting(db, 'featuredPatternIds', ids);
    await audit(c, adminId, 'featured.set', 'settings', null, { count: ids.length });
    return readSettings(db);
  },
};
