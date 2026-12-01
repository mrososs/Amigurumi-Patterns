import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { RAW_OPERATION_IDS, routes } from '@amigurumi/contracts';
import { handlers } from '../src/modules/index.ts';

async function rows<T>(sql: string): Promise<T[]> {
  return (await env.DB.prepare(sql).all<T>()).results;
}

describe('database migrations', () => {
  it('creates every table of the data model', async () => {
    const tables = (
      await rows<{ name: string }>(
        "select name from sqlite_master where type = 'table' and name not like '\\_%' escape '\\' and name not like 'sqlite_%'",
      )
    ).map((r) => r.name);
    for (const expected of [
      'users',
      'sessions',
      'accounts',
      'verifications',
      'refresh_tokens',
      'admin_users',
      'admin_sessions',
      'categories',
      'tags',
      'patterns',
      'pattern_tags',
      'pattern_articles',
      'pattern_article_revisions',
      'pattern_media',
      'media_assets',
      'favorites',
      'reading_progress',
      'highlights',
      'sticky_notes',
      'reading_preferences',
      'reminders',
      'notification_preferences',
      'devices',
      'notifications',
      'broadcasts',
      'notification_deliveries',
      'analytics_events',
      'analytics_daily',
      'ad_placements',
      'app_settings',
      'audit_logs',
      'email_outbox',
      'rate_limits',
    ]) {
      expect(tables, expected).toContain(expected);
    }
  });

  it('records the migration history', async () => {
    const applied = await rows<{ name: string }>('select name from d1_migrations order by id');
    expect(applied.map((m) => m.name)).toEqual([
      '0000_init.sql',
      '0001_email_verified_avatars_push.sql',
      '0002_notebook.sql',
    ]);
  });

  it('has no foreign key violations on an empty database', async () => {
    expect(await rows('pragma foreign_key_check')).toEqual([]);
  });

  it('indexes the hot public query paths', async () => {
    const idx = (
      await rows<{ name: string }>("select name from sqlite_master where type = 'index'")
    ).map((r) => r.name);
    for (const expected of [
      'patterns_public_idx',
      'patterns_slug_uq',
      'patterns_category_idx',
      'patterns_popular_idx',
      'favorites_user_created_idx',
      'reading_progress_user_last_idx',
      'highlights_user_pattern_idx',
      'sticky_notes_user_pattern_idx',
      'notifications_user_created_idx',
      'users_email_uq',
      'analytics_events_dedupe_uq',
    ]) {
      expect(idx, expected).toContain(expected);
    }
  });

  it('uses index lookups (no full scan) for the public catalogue listing', async () => {
    const plan = await rows<{ detail: string }>(
      "explain query plan select * from patterns where status = 'published' and locale = 'en' order by published_at desc limit 20",
    );
    expect(plan.map((p) => p.detail).join(' ')).toMatch(/USING INDEX patterns_public_idx/);
  });

  it('enforces foreign keys', async () => {
    await expect(
      env.DB.prepare(
        "insert into favorites (user_id, pattern_id, created_at) values ('nope', 'nope', 'x')",
      ).run(),
    ).rejects.toThrow();
  });
});

describe('contract coverage', () => {
  it('implements every operation of the shared route table', () => {
    const json = routes.filter((r) => !('raw' in r)).map((r) => r.operationId);
    const missing = json.filter((id) => !(id in handlers));
    expect(missing).toEqual([]);
  });

  it('mounts every raw (image-byte) operation by hand, and nothing else', () => {
    expect([...RAW_OPERATION_IDS].sort()).toEqual(
      ['adminUploadMediaContent', 'getMedia', 'getMyAvatar', 'uploadMyAvatar'].sort(),
    );
    for (const id of RAW_OPERATION_IDS) expect(id in handlers, id).toBe(false);
  });
});

describe('migration 0001', () => {
  it('adds the verification timestamp, avatars, encrypted push tokens and the reminder ledger', async () => {
    const cols = async (t: string) =>
      (await rows<{ name: string }>(`select name from pragma_table_info('${t}')`)).map(
        (c) => c.name,
      );
    expect(await cols('users')).toContain('email_verified_at');
    expect(await cols('devices')).toContain('token_ciphertext');
    expect(await cols('user_avatars')).toEqual(
      expect.arrayContaining(['id', 'user_id', 'r2_key', 'mime_type', 'bytes', 'width', 'height']),
    );
    expect(await cols('reminder_runs')).toEqual(['reminder_id', 'fire_key', 'created_at']);
  });

  it('keeps one avatar per reader and removes it with the account (foreign key)', async () => {
    const fks = await rows<{ table: string; on_delete: string }>(
      'select "table", on_delete from pragma_foreign_key_list(\'user_avatars\')',
    );
    expect(fks).toEqual([{ table: 'users', on_delete: 'CASCADE' }]);
  });
});

describe('contract coverage (continued)', () => {
  it('has no extra handlers that are not in the contract', () => {
    const known = new Set(routes.map((r) => r.operationId as string));
    expect(Object.keys(handlers).filter((id) => !known.has(id))).toEqual([]);
  });
});
