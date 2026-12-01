/** Fixed "now" the fixtures are written against, so seeded data is deterministic. */
export const FIXTURE_NOW = '2026-11-30T09:00:00.000Z';

const DAY = 24 * 60 * 60 * 1000;

/** ISO timestamp `days` before the fixture clock (negative = after). Optional `hours` shifts within the day. */
export function daysAgo(days: number, hours = 0): string {
  return new Date(Date.parse(FIXTURE_NOW) - days * DAY - hours * 3_600_000).toISOString();
}
