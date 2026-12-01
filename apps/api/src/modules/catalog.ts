import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  adPlacements,
  categories,
  favorites,
  patterns,
  patternArticles,
  patternTags,
  tags,
} from '@amigurumi/database';
import type { Context } from 'hono';
import type { AdPlacement } from '@amigurumi/contracts';
import type { AppEnv } from '../env.ts';
import {
  PUBLISHED,
  buildDetail,
  categoryCounts,
  getPublished,
  pagePatterns,
  tagCounts,
  toCategories,
  toSummaries,
  toTag,
} from '../services/patterns.ts';
import { notFound } from '../utils/errors.ts';
import { readSettings } from '../services/settings.ts';
import { normalizeSearch } from '../utils/text.ts';
import type { HandlerMap } from '../routes/define.ts';

/**
 * Public catalogue responses may be stored but must be revalidated on every use (`no-cache`), so an unpublished or archived
 * pattern disappears from the next request instead of lingering for a minute in a browser or CDN cache. Drafts never reach
 * these handlers.
 */
function cachePublic(c: Context<AppEnv>): void {
  c.header('Cache-Control', 'public, max-age=0, must-revalidate');
}

export function toAdPlacement(row: typeof adPlacements.$inferSelect): AdPlacement {
  return {
    id: row.id,
    slot: row.slot,
    provider: row.provider,
    format: row.format,
    adUnitId: row.adUnitId,
    testMode: row.testMode,
    enabled: row.enabled,
    everyNth: row.everyNth,
    reservedHeight: row.reservedHeight,
    updatedAt: row.updatedAt,
  };
}

async function featuredIds(db: Parameters<typeof categoryCounts>[0]): Promise<string[]> {
  return (await readSettings(db)).featuredPatternIds;
}

export const catalogHandlers: HandlerMap = {
  async getConfig({ c, db }) {
    const settings = await readSettings(db);
    cachePublic(c);
    const [ads] = await db
      .select({ n: sql<number>`count(*)` })
      .from(adPlacements)
      .where(eq(adPlacements.enabled, true));
    return {
      minSupportedAppVersion: settings.minSupportedAppVersion,
      apiVersion: 1 as const,
      features: { ads: Number(ads?.n ?? 0) > 0, voiceReader: settings.voiceReaderEnabled },
    };
  },

  async getAdConfig({ c, db }) {
    cachePublic(c);
    const rows = await db.select().from(adPlacements).where(eq(adPlacements.enabled, true));
    // Values come from the admin-managed table only: there is no sample or invented ad configuration.
    return { items: rows.map(toAdPlacement), isSampleData: false };
  },

  async getHomeFeed({ c, db, query }) {
    cachePublic(c);
    const localeCond = query.locale ? [eq(patterns.locale, query.locale)] : [];
    const [newest, popular, cats, counts] = await Promise.all([
      pagePatterns(c, { where: [PUBLISHED, ...localeCond], order: 'newest', page: 1, pageSize: 8 }),
      pagePatterns(c, {
        where: [PUBLISHED, ...localeCond],
        order: 'popular',
        page: 1,
        pageSize: 8,
      }),
      db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.slug)),
      categoryCounts(db),
    ]);
    const ids = await featuredIds(db);
    const unordered = ids.length
      ? await db
          .select()
          .from(patterns)
          .where(and(PUBLISHED, inArray(patterns.id, ids), ...localeCond))
      : [];
    const featuredRows = [...unordered].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    const featured = featuredRows.length
      ? await toSummaries(
          db,
          featuredRows,
          c.var.config.mediaPublicBaseUrl || `${new URL(c.req.url).origin}/api/v1/media`,
        )
      : popular.items.slice(0, 5);
    return {
      featured,
      newest: newest.items,
      popular: popular.items,
      categories: await toCategories(c, cats, counts),
    };
  },

  async listPatterns({ c, query }) {
    cachePublic(c);
    const where = [
      PUBLISHED,
      ...(query.locale ? [eq(patterns.locale, query.locale)] : []),
      ...(query.categoryId ? [eq(patterns.categoryId, query.categoryId)] : []),
      ...(query.difficulty ? [eq(patterns.difficulty, query.difficulty)] : []),
      ...(query.tagId
        ? [
            sql`exists (select 1 from ${patternTags} where ${patternTags.patternId} = ${patterns.id} and ${patternTags.tagId} = ${query.tagId})`,
          ]
        : []),
    ];
    return pagePatterns(c, {
      where,
      order: query.sort,
      page: query.page,
      pageSize: query.pageSize,
    });
  },

  /**
   * Substring search over normalised title, summary and article text of published patterns (all terms must match).
   * This scans the published set; at catalogue sizes in the hundreds that is fine. FTS5 is the planned upgrade (docs/backend/DATABASE-SCHEMA.md).
   */
  async searchPatterns({ c, query }) {
    const terms = normalizeSearch(query.q).split(' ').filter(Boolean).slice(0, 6);
    const matchers = terms.map(
      (t) =>
        sql`exists (select 1 from ${patternArticles} where ${patternArticles.patternId} = ${patterns.id} and instr(${patternArticles.searchText}, ${t}) > 0)`,
    );
    return pagePatterns(c, {
      where: [PUBLISHED, ...(query.locale ? [eq(patterns.locale, query.locale)] : []), ...matchers],
      order: 'newest',
      page: query.page,
      pageSize: query.pageSize,
    });
  },

  async getPattern({ c, db, params, user }) {
    const row = await getPublished(db, params.id);
    const detail = await buildDetail(c, row);
    if (!detail) throw notFound('Pattern');
    // The response differs per caller, so every cache must key on the credentials it was requested with.
    c.header('Vary', 'Authorization, Cookie');
    if (user) {
      // Personalised (favorited): never stored by a shared cache, never replayed to anyone else.
      c.header('Cache-Control', 'private, no-store');
      const [fav] = await db
        .select({ n: sql<number>`1` })
        .from(favorites)
        .where(and(eq(favorites.userId, user.userId), eq(favorites.patternId, row.id)))
        .limit(1);
      detail.favorited = fav !== undefined;
    } else {
      cachePublic(c);
      c.header('ETag', `W/"${row.id}-${detail.article.revision}-${row.updatedAt}"`);
    }
    return detail;
  },

  async listCategories({ c, db }) {
    cachePublic(c);
    const [rows, counts] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.slug)),
      categoryCounts(db),
    ]);
    return { items: await toCategories(c, rows, counts) };
  },

  async listTags({ c, db }) {
    cachePublic(c);
    const [rows, counts] = await Promise.all([
      db.select().from(tags).orderBy(asc(tags.slug)),
      tagCounts(db),
    ]);
    return { items: rows.map((row) => toTag(row, counts.get(row.id) ?? 0)) };
  },
};
