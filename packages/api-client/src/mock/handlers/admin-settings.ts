import { fail, ok, type HandlerGroup } from '../types.ts';
import { withAdmin } from './util.ts';
import { isPublished } from './views.ts';

export const adminSettingsHandlers: HandlerGroup<
  'adminGetSettings' | 'adminUpdateSettings' | 'adminSetFeaturedPatterns'
> = {
  adminGetSettings: withAdmin(({ db }) => ok(db.settings)),

  adminUpdateSettings: withAdmin(({ db, input, now }) => {
    const { minSupportedAppVersion, voiceReaderEnabled } = input.body;
    if (minSupportedAppVersion !== undefined)
      db.settings.minSupportedAppVersion = minSupportedAppVersion;
    if (voiceReaderEnabled !== undefined) db.settings.voiceReaderEnabled = voiceReaderEnabled;
    db.settings.updatedAt = now.toISOString();
    return ok(db.settings);
  }),

  // Published patterns only, at most 10 (the schema), no duplicates (the schema), and the order is kept.
  adminSetFeaturedPatterns: withAdmin(({ db, input, now }) => {
    const { patternIds } = input.body;
    const problems = patternIds.flatMap((id, i) => {
      const pattern = db.patterns.get(id);
      if (!pattern) return [{ path: `patternIds.${i}`, message: 'Pattern does not exist' }];
      return isPublished(pattern)
        ? []
        : [{ path: `patternIds.${i}`, message: 'Only published patterns can be featured' }];
    });
    if (problems.length > 0)
      return fail('validation_failed', 'Invalid featured patterns', problems);
    db.settings.featuredPatternIds = [...patternIds];
    db.settings.updatedAt = now.toISOString();
    return ok(db.settings);
  }),
};
