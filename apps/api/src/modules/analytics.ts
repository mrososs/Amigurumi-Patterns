import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { analyticsDaily, analyticsEvents, patterns, users } from '@amigurumi/database';
import type { AnalyticsOverview } from '@amigurumi/contracts';
import { sha256Hex } from '../security/crypto.ts';
import type { HandlerMap } from '../routes/define.ts';
import { uuidv7 } from '../utils/ids.ts';

const METRIC: Record<string, string> = {
  app_open: 'app_open',
  pattern_open: 'pattern_open',
  pattern_complete: 'pattern_complete',
  search_performed: 'search',
  favorite_added: 'favorite_added',
  voice_reader_started: 'voice_reader',
  ad_impression: 'ad_impression',
  ad_click: 'ad_click',
};

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SKEW_MS = 5 * 60 * 1000;
const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const dayOf = (iso: string) => iso.slice(0, 10);

/**
 * PRIVACY: events carry no user id and no free text (the contract rejects both). Dashboards read aggregates.
 * There is no revenue data anywhere in this module: ad events are counted, never valued.
 */
export const analyticsHandlers: HandlerMap = {
  /**
   * Idempotent. The same event (name, session, pattern, minute) hashes to one `dedupe_key`, so client retries and duplicate
   * sends collapse into one row, and aggregates only grow for rows that were genuinely inserted.
   */
  async ingestAnalytics({ db, body }) {
    const now = Date.now();
    const fresh = body.events.filter((e) => {
      const t = Date.parse(e.occurredAt);
      return t > now - MAX_AGE_MS && t < now + MAX_SKEW_MS;
    });
    if (fresh.length === 0) return { ok: true as const };

    const prepared = await Promise.all(
      fresh.map(async (event) => ({
        event,
        dedupeKey: await sha256Hex(
          `${event.name}|${event.sessionId}|${event.patternId ?? ''}|${event.occurredAt.slice(0, 16)}`,
        ),
      })),
    );

    // One statement per event: D1 allows at most 100 bound parameters per statement.
    const statements = prepared.map(({ event, dedupeKey }) =>
      db
        .insert(analyticsEvents)
        .values({
          id: uuidv7(),
          name: event.name,
          occurredAt: event.occurredAt,
          anonymousId: event.anonymousId,
          sessionId: event.sessionId,
          locale: event.locale,
          patternId: event.patternId ?? null,
          propsJson: JSON.stringify(event.props ?? {}),
          dedupeKey,
        })
        .onConflictDoNothing()
        .returning({ id: analyticsEvents.id }),
    );
    const results = await db.batch(
      statements as [(typeof statements)[number], ...typeof statements],
    );

    const increments = new Map<
      string,
      { date: string; metric: string; dimension: string; n: number }
    >();
    const opens = new Map<string, number>();
    prepared.forEach(({ event }, i) => {
      if ((results[i]?.length ?? 0) === 0) return; // duplicate
      const metric = METRIC[event.name];
      if (!metric) return;
      const dimension = event.patternId ?? (metric === 'app_open' ? event.locale : '');
      const date = dayOf(event.occurredAt);
      const key = `${date}|${metric}|${dimension}`;
      const entry = increments.get(key) ?? { date, metric, dimension, n: 0 };
      entry.n += 1;
      increments.set(key, entry);
      if (event.name === 'pattern_open' && event.patternId) {
        opens.set(event.patternId, (opens.get(event.patternId) ?? 0) + 1);
      }
    });

    const writes = [
      ...[...increments.values()].map((i) =>
        db
          .insert(analyticsDaily)
          .values({ date: i.date, metric: i.metric, dimension: i.dimension, value: i.n })
          .onConflictDoUpdate({
            target: [analyticsDaily.date, analyticsDaily.metric, analyticsDaily.dimension],
            set: { value: sql`${analyticsDaily.value} + ${i.n}` },
          }),
      ),
      ...[...opens.entries()].map(([patternId, n]) =>
        db
          .update(patterns)
          .set({ viewCount: sql`${patterns.viewCount} + ${n}` })
          .where(eq(patterns.id, patternId)),
      ),
    ];
    if (writes.length > 0) await db.batch(writes as [(typeof writes)[number], ...typeof writes]);
    return { ok: true as const };
  },

  async adminAnalyticsOverview({ db, query }): Promise<AnalyticsOverview> {
    const days = RANGE_DAYS[query.range];
    const startMs = Date.now() - (days - 1) * DAY_MS;
    const dates = Array.from({ length: days }, (_, i) =>
      new Date(startMs + i * DAY_MS).toISOString().slice(0, 10),
    );
    const startDate = dates[0] ?? '';

    const dailyRows = await db
      .select({
        date: analyticsDaily.date,
        metric: analyticsDaily.metric,
        n: sql<number>`sum(${analyticsDaily.value})`,
      })
      .from(analyticsDaily)
      .where(
        and(
          gte(analyticsDaily.date, startDate),
          inArray(analyticsDaily.metric, ['pattern_open', 'pattern_complete']),
        ),
      )
      .groupBy(analyticsDaily.date, analyticsDaily.metric);
    const activeRows = await db
      .select({
        date: sql<string>`substr(${analyticsEvents.occurredAt}, 1, 10)`,
        n: sql<number>`count(distinct ${analyticsEvents.anonymousId})`,
      })
      .from(analyticsEvents)
      .where(gte(analyticsEvents.occurredAt, startDate))
      .groupBy(sql`substr(${analyticsEvents.occurredAt}, 1, 10)`);
    const [activeTotal] = await db
      .select({ n: sql<number>`count(distinct ${analyticsEvents.anonymousId})` })
      .from(analyticsEvents)
      .where(gte(analyticsEvents.occurredAt, startDate));
    const langRows = await db
      .select({
        locale: analyticsEvents.locale,
        n: sql<number>`count(distinct ${analyticsEvents.anonymousId})`,
      })
      .from(analyticsEvents)
      .where(gte(analyticsEvents.occurredAt, startDate))
      .groupBy(analyticsEvents.locale);
    const [newUsers] = await db
      .select({ n: sql<number>`count(*)` })
      .from(users)
      .where(gte(users.createdAt, new Date(startMs)));

    const byDay = (date: string, metric: string) =>
      Number(dailyRows.find((r) => r.date === date && r.metric === metric)?.n ?? 0);
    const activeByDay = new Map(activeRows.map((r) => [r.date, Number(r.n)]));
    const daily = dates.map((date) => ({
      date,
      activeUsers: activeByDay.get(date) ?? 0,
      patternOpens: byDay(date, 'pattern_open'),
      completions: byDay(date, 'pattern_complete'),
    }));
    const patternOpens = daily.reduce((s, d) => s + d.patternOpens, 0);
    const completions = daily.reduce((s, d) => s + d.completions, 0);

    const top = await db
      .select({
        patternId: analyticsDaily.dimension,
        opens: sql<number>`sum(${analyticsDaily.value})`,
      })
      .from(analyticsDaily)
      .where(and(gte(analyticsDaily.date, startDate), eq(analyticsDaily.metric, 'pattern_open')))
      .groupBy(analyticsDaily.dimension)
      .orderBy(desc(sql`sum(${analyticsDaily.value})`))
      .limit(10);
    const topIds = top.map((t) => t.patternId).filter(Boolean);
    const titles = topIds.length
      ? await db
          .select({ id: patterns.id, title: patterns.title, completions: patterns.completionCount })
          .from(patterns)
          .where(inArray(patterns.id, topIds))
      : [];

    const langTotal = langRows.reduce((s, r) => s + Number(r.n), 0);
    const share = (locale: 'ar' | 'en') =>
      langTotal === 0 ? 0 : Number(langRows.find((r) => r.locale === locale)?.n ?? 0) / langTotal;

    return {
      range: query.range,
      isSampleData: false,
      totals: {
        activeUsers: Number(activeTotal?.n ?? 0),
        newUsers: Number(newUsers?.n ?? 0),
        patternOpens,
        completions,
        averageCompletionRate: patternOpens === 0 ? 0 : Math.min(1, completions / patternOpens),
      },
      daily,
      topPatterns: top.flatMap((t) => {
        const p = titles.find((x) => x.id === t.patternId);
        return p
          ? [
              {
                patternId: p.id,
                title: p.title,
                opens: Number(t.opens),
                completions: p.completions,
              },
            ]
          : [];
      }),
      languageSplit: { ar: share('ar'), en: share('en') },
    };
  },
};
