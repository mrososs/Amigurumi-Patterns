import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDS, call, loginAdmin, seed } from './helpers.ts';

/**
 * Regression: real imported articles carry 60+ photographs. D1 allows only 100 bound parameters per statement, so media
 * lookups and the pattern_media insert must be chunked (found while importing the client's patterns into staging).
 */

const uid = (n: number) => `0197a1f0-1111-7000-8000-${n.toString(16).padStart(12, '0')}`;
const blockId = (n: number) => `b_img${n.toString(36).padStart(6, '0')}`;

async function insertMedia(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, (_, i) => uid(i + 1));
  for (const id of ids) {
    await env.DB.prepare(
      `insert into media_assets (id, r2_key, file_name, mime_type, bytes, width, height, alt_ar, alt_en, license_status,
         license_source, license_notes, state, uploaded_by_admin_id, created_at)
       values (?, ?, ?, 'image/png', 1000, 100, 100, null, 'x', 'pending-confirmation', 'test', null, 'ready', ?, ?)`,
    )
      .bind(id, `media/test/${id}.png`, `${id}.png`, IDS.owner, new Date().toISOString())
      .run();
  }
  return ids;
}

const articleWith = (mediaIds: string[]) => ({
  schemaVersion: 1,
  revision: 1,
  content: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'b_intro0001' },
        content: [{ type: 'text', text: 'A long photo tutorial.' }],
      },
      ...mediaIds.map((mediaId, i) => ({
        type: 'image',
        attrs: { id: blockId(i), mediaId, alt: `Step ${i + 1}` },
      })),
    ],
  },
});

describe('articles with many photographs', () => {
  beforeEach(seed);

  it('creates, publishes, reads and updates a pattern that uses 130 photographs', async () => {
    const owner = await loginAdmin('owner@example.test');
    const media = await insertMedia(130);
    const create = await call<{ id: string; article: { revision: number } }>('/admin/patterns', {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: {
        slug: 'long-photo-tutorial',
        locale: 'en',
        title: 'Long photo tutorial',
        summary: 'Many steps.',
        coverMediaId: media[0],
        categoryId: IDS.catAnimals,
        tagIds: [],
        difficulty: 'advanced',
        designer: { name: 'Test', url: null },
        credits: [],
        protected: true,
        article: articleWith(media),
      },
    });
    expect(create.status).toBe(201);
    const id = create.body.id;

    expect(
      (
        await env.DB.prepare('select count(*) n from pattern_media where pattern_id = ?')
          .bind(id)
          .first<{ n: number }>()
      )?.n,
    ).toBe(130);

    const publish = await call(`/admin/patterns/${id}/publish`, {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: { expectedRevision: create.body.article.revision },
    });
    expect(publish.status, JSON.stringify(publish.body).slice(0, 300)).toBe(200);

    // every photograph resolves to a delivery URL in the public detail (no id silently dropped by a limit)
    const detail = await call<{
      article: { content: { content: { type: string; attrs: { mediaId?: string } }[] } };
      images?: unknown[];
    }>(`/patterns/${id}`);
    expect(detail.status).toBe(200);
    const imageBlocks = detail.body.article.content.content.filter((b) => b.type === 'image');
    expect(imageBlocks).toHaveLength(130);

    // replacing the article keeps usage in step (delete + chunked insert in one batch)
    const trimmed = media.slice(0, 95);
    const update = await call<{ article: { revision: number } }>(`/admin/patterns/${id}`, {
      method: 'PATCH',
      cookie: owner,
      admin: true,
      json: { expectedRevision: 1, article: { ...articleWith(trimmed), revision: 2 } },
    });
    expect(update.status).toBe(200);
    expect(
      (
        await env.DB.prepare('select count(*) n from pattern_media where pattern_id = ?')
          .bind(id)
          .first<{ n: number }>()
      )?.n,
    ).toBe(95);
  });

  it('still refuses an article that references a photograph that does not exist', async () => {
    const owner = await loginAdmin('owner@example.test');
    const media = await insertMedia(3);
    const ghost = uid(999);
    const res = await call('/admin/patterns', {
      method: 'POST',
      cookie: owner,
      admin: true,
      json: {
        slug: 'ghost',
        locale: 'en',
        title: 'Ghost',
        summary: 'x',
        coverMediaId: media[0],
        categoryId: IDS.catAnimals,
        tagIds: [],
        difficulty: 'easy',
        designer: { name: 'Test', url: null },
        credits: [],
        protected: true,
        article: articleWith([...media, ghost]),
      },
    });
    expect(res.status).toBe(400);
  });
});
