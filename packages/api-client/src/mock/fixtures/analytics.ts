import type { AnalyticsOverview } from '@amigurumi/contracts';
import type { StoredPattern } from './patterns.ts';

const DAYS = { '7d': 7, '30d': 30, '90d': 90 } as const;

/** Deterministic pseudo-noise in [0, 1) from an integer, so the series never changes between calls. */
function noise(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function isoDate(now: Date, offset: number): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
  return d.toISOString().slice(0, 10);
}

/**
 * Sample usage numbers for the dashboard. The shape is real, the numbers are fixture data and
 * the response says so with `isSampleData: true`.
 */
export function buildOverview(
  range: keyof typeof DAYS,
  now: Date,
  patterns: readonly StoredPattern[],
  /** Real events the mock received this session, counted on top of the sample series for today. */
  ingested: { opens: number; completions: number },
): AnalyticsOverview {
  const length = DAYS[range];
  const daily = Array.from({ length }, (_, i) => {
    const age = length - 1 - i;
    const weekday = new Date(now.getTime() - age * 86_400_000).getUTCDay();
    const weekend = weekday === 5 || weekday === 6 ? 1.18 : 1;
    const trend = 1 + (length - age) * 0.004;
    const activeUsers = Math.round(
      (310 + noise(age) * 90 + Math.sin(age / 3) * 35) * weekend * trend,
    );
    const patternOpens = Math.round(activeUsers * (2.1 + noise(age + 100) * 0.7));
    const completions = Math.round(patternOpens * (0.24 + noise(age + 200) * 0.1));
    const isToday = age === 0;
    return {
      date: isoDate(now, age),
      activeUsers,
      patternOpens: patternOpens + (isToday ? ingested.opens : 0),
      completions: completions + (isToday ? ingested.completions : 0),
    };
  });

  const sum = (pick: (d: (typeof daily)[number]) => number): number =>
    daily.reduce((total, d) => total + pick(d), 0);
  const opens = sum((d) => d.patternOpens);
  const completions = sum((d) => d.completions);
  const peak = Math.max(...daily.map((d) => d.activeUsers));

  const top = patterns
    .filter((p) => p.status === 'published')
    .sort((a, b) => b.views - a.views)
    .slice(0, 8)
    .map((p) => {
      const share = length / 90;
      const patternOpens = Math.max(1, Math.round(p.views * (0.35 + 0.65 * share)));
      return {
        patternId: p.id,
        title: p.title,
        opens: patternOpens,
        completions: Math.round(patternOpens * (0.22 + noise(p.views) * 0.14)),
      };
    });

  return {
    range,
    isSampleData: true,
    totals: {
      activeUsers: Math.round(peak * 2.6),
      newUsers: Math.round(sum((d) => d.activeUsers) * 0.035),
      patternOpens: opens,
      completions,
      averageCompletionRate: opens === 0 ? 0 : Math.min(1, completions / opens),
    },
    daily,
    topPatterns: top,
    languageSplit: { ar: 0.64, en: 0.36 },
  };
}
