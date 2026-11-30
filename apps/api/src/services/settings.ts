import { eq, inArray } from 'drizzle-orm';
import { appSettings } from '@amigurumi/database';
import type { AppSettings } from '@amigurumi/contracts';
import type { Db } from '../db/client.ts';
import { nowIso } from '../utils/ids.ts';

export const SETTING_KEYS = [
  'featuredPatternIds',
  'minSupportedAppVersion',
  'voiceReaderEnabled',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

const DEFAULTS: Omit<AppSettings, 'updatedAt'> = {
  featuredPatternIds: [],
  minSupportedAppVersion: '1.0.0',
  voiceReaderEnabled: true,
};

/** Reads the three administrator-managed settings, falling back to safe defaults for anything never set or malformed. */
export async function readSettings(db: Db): Promise<AppSettings> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(inArray(appSettings.key, [...SETTING_KEYS]));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const parse = <T>(key: SettingKey, fallback: T, valid: (v: unknown) => v is T): T => {
    const row = byKey.get(key);
    if (!row) return fallback;
    try {
      const value: unknown = JSON.parse(row.valueJson);
      return valid(value) ? value : fallback;
    } catch {
      return fallback;
    }
  };
  const updated = rows.map((r) => r.updatedAt).sort();
  return {
    featuredPatternIds: parse(
      'featuredPatternIds',
      DEFAULTS.featuredPatternIds,
      (v): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string'),
    ),
    minSupportedAppVersion: parse(
      'minSupportedAppVersion',
      DEFAULTS.minSupportedAppVersion,
      (v): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v),
    ),
    voiceReaderEnabled: parse(
      'voiceReaderEnabled',
      DEFAULTS.voiceReaderEnabled,
      (v): v is boolean => typeof v === 'boolean',
    ),
    updatedAt: updated.at(-1) ?? null,
  };
}

export async function writeSetting(db: Db, key: SettingKey, value: unknown): Promise<void> {
  const row = { key, valueJson: JSON.stringify(value), updatedAt: nowIso() };
  await db
    .insert(appSettings)
    .values(row)
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: row.valueJson, updatedAt: row.updatedAt },
    });
}

export async function deleteSetting(db: Db, key: SettingKey): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, key));
}
