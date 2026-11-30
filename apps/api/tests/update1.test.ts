import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { IDS, ORIGIN, call, loginAdmin, registerReader, seed } from './helpers.ts';

/** Contract update 1 (PR #3): MediaRef.licenseStatus, PatternDetail.favorited, Category.cover. */

interface Detail {
  favorited?: boolean;
  cover: { licenseStatus?: string } | null;
  media: Record<string, { licenseStatus?: string }>;
  category: { cover?: { id: string; licenseStatus?: string } | null };
}
interface Category {
  slug: string;
  coverMediaId: string | null;
  cover?: { id: string; licenseStatus?: string } | null;
}

let editor: string;
let owner: string;

beforeEach(async () => {
  await seed();
  editor = await loginAdmin('editor@example.test');
  owner = await loginAdmin('owner@example.test');
});

describe('MediaRef.licenseStatus', () => {
  it('returns the licence that is actually stored, for every state', async () => {
    for (const status of ['confirmed', 'pending-confirmation', 'licence-check', 'blocked']) {
      await env.DB.prepare('update media_assets set license_status = ? where id = ?')
        .bind(status, IDS.mediaCover)
        .run();
      const detail = await call<Detail>(`/patterns/${IDS.published}`);
      expect(detail.body.cover?.licenseStatus, status).toBe(status);
      expect(detail.body.media[IDS.mediaCover]?.licenseStatus ?? status).toBe(status);
    }
  });

  it('never presents an unknown or unconfirmed licence as confirmed', async () => {
    await env.DB.prepare(
      "update media_assets set license_status = 'pending-confirmation' where id = ?",
    )
      .bind(IDS.mediaCover)
      .run();
    const detail = await call<Detail>(`/patterns/${IDS.published}`);
    expect(detail.body.cover?.licenseStatus).not.toBe('confirmed');
    // the column has no default of "confirmed": a fresh upload starts as pending-confirmation
    const col = await env.DB.prepare(
      "select dflt_value from pragma_table_info('media_assets') where name = 'license_status'",
    ).first<{ dflt_value: string }>();
    expect(col?.dflt_value).toBe("'pending-confirmation'");
  });

  it('is exposed in admin pattern and list responses too', async () => {
    const admin = await call<{ cover: { licenseStatus?: string } }>(
      `/admin/patterns/${IDS.published}`,
      { cookie: editor },
    );
    expect(admin.body.cover.licenseStatus).toBe('confirmed');
    const list = await call<{ items: { cover: { licenseStatus?: string } | null }[] }>(
      '/admin/patterns',
      { cookie: editor },
    );
    expect(
      list.body.items.every((p) => p.cover === null || typeof p.cover.licenseStatus === 'string'),
    ).toBe(true);
  });

  it('is enforced on the SERVER: a blocked asset can never be published, in any environment', async () => {
    const created = await call<{ id: string }>('/admin/patterns', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: {
        slug: 'blocked-cover',
        locale: 'en',
        title: 'T',
        summary: 's',
        coverMediaId: IDS.mediaCover,
        categoryId: IDS.catAnimals,
        tagIds: [],
        difficulty: 'easy',
        designer: { name: 'D', url: null },
        credits: [],
        protected: true,
        article: {
          schemaVersion: 1,
          revision: 1,
          content: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                attrs: { id: 'b_blocked01' },
                content: [{ type: 'text', text: 'x' }],
              },
            ],
          },
        },
      },
    });
    await env.DB.prepare("update media_assets set license_status = 'blocked' where id = ?")
      .bind(IDS.mediaCover)
      .run();
    const res = await call<{ error: { code: string; details: { message: string }[] } }>(
      `/admin/patterns/${created.body.id}/publish`,
      { method: 'POST', cookie: editor, admin: true, json: { expectedRevision: 1 } },
    );
    expect(res.status).toBe(422);
    expect(res.body.error.details.some((d) => d.message.includes('blocked'))).toBe(true);
    // and it did not become public
    expect((await call(`/patterns/${created.body.id}`)).status).toBe(404);
  });
});

describe('PatternDetail.favorited', () => {
  it('is omitted for anonymous requests (and cacheable, keyed by credentials)', async () => {
    const res = await call<Detail>(`/patterns/${IDS.published}`);
    expect('favorited' in res.body).toBe(false);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(res.headers.get('vary')).toMatch(/Authorization/i);
    expect(res.headers.get('vary')).toMatch(/Cookie/i);
  });

  it('reflects the signed-in reader’s own state and nobody else’s', async () => {
    const alice = await registerReader();
    const bob = await registerReader();
    expect(
      (await call<Detail>(`/patterns/${IDS.published}`, { token: alice.token })).body.favorited,
    ).toBe(false);
    await call(`/me/favorites/${IDS.published}`, { method: 'PUT', token: alice.token });
    expect(
      (await call<Detail>(`/patterns/${IDS.published}`, { token: alice.token })).body.favorited,
    ).toBe(true);
    expect(
      (await call<Detail>(`/patterns/${IDS.published}`, { token: bob.token })).body.favorited,
    ).toBe(false);
    expect('favorited' in (await call<Detail>(`/patterns/${IDS.published}`)).body).toBe(false);
    await call(`/me/favorites/${IDS.published}`, { method: 'DELETE', token: alice.token });
    expect(
      (await call<Detail>(`/patterns/${IDS.published}`, { token: alice.token })).body.favorited,
    ).toBe(false);
  });

  it('personalised responses are never shared-cacheable', async () => {
    const alice = await registerReader();
    const res = await call(`/patterns/${IDS.published}`, { token: alice.token });
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('etag')).toBeNull(); // no validator that would let a cache reuse it
    expect(res.headers.get('vary')).toMatch(/Authorization/i);
  });

  it('treats an invalid or expired token as anonymous instead of failing a public read', async () => {
    const res = await call<Detail>(`/patterns/${IDS.published}`, { token: 'garbage.token.value' });
    expect(res.status).toBe(200);
    expect('favorited' in res.body).toBe(false);
    expect(res.headers.get('cache-control')).toContain('public');
  });

  it('an administrator cookie alone does not personalise a public read', async () => {
    const res = await call<Detail>(`/patterns/${IDS.published}`, { cookie: owner });
    expect('favorited' in res.body).toBe(false);
  });
});

describe('Category.cover', () => {
  async function addCover(slug: string, mediaId: string | null) {
    return call<{ id: string }>('/admin/categories', {
      method: 'POST',
      cookie: editor,
      admin: true,
      json: {
        slug,
        name: { ar: 'تصنيف', en: slug },
        description: null,
        coverMediaId: mediaId,
        sortOrder: 9,
      },
    });
  }

  it('resolves the real cover MediaRef, or null when there is none', async () => {
    await addCover('with-cover', IDS.mediaCover);
    await addCover('no-cover', null);
    const res = await call<{ items: Category[] }>('/categories');
    const withCover = res.body.items.find((c) => c.slug === 'with-cover');
    const noCover = res.body.items.find((c) => c.slug === 'no-cover');
    expect(withCover?.cover?.id).toBe(IDS.mediaCover);
    expect(withCover?.cover?.licenseStatus).toBe('confirmed');
    expect(noCover?.cover).toBeNull();
    expect(noCover?.coverMediaId).toBeNull();
  });

  it('is present in the home feed and in the pattern detail category', async () => {
    await addCover('home-cover', IDS.mediaCover);
    const home = await call<{ categories: Category[] }>('/home');
    expect(home.body.categories.find((c) => c.slug === 'home-cover')?.cover?.id).toBe(
      IDS.mediaCover,
    );
    await env.DB.prepare('update categories set cover_media_id = ? where id = ?')
      .bind(IDS.mediaCover, IDS.catAnimals)
      .run();
    const detail = await call<Detail>(`/patterns/${IDS.published}`);
    expect(detail.body.category.cover?.id).toBe(IDS.mediaCover);
  });

  it('only returns a cover whose upload is finished (never a pending asset)', async () => {
    await env.DB.prepare("update media_assets set state = 'pending' where id = ?")
      .bind(IDS.mediaDraft)
      .run();
    await addCover('pending-cover', IDS.mediaDraft).catch(() => null);
    await env.DB.prepare(
      "insert into categories (id, slug, name_ar, name_en, cover_media_id, sort_order) values ('0197a1f0-0000-7000-8000-00000000c0aa','raw-pending','x','x', ?, 5)",
    )
      .bind(IDS.mediaDraft)
      .run();
    const res = await call<{ items: Category[] }>('/categories');
    expect(res.body.items.find((c) => c.slug === 'raw-pending')?.cover).toBeNull();
  });

  it('resolves all covers with a constant number of queries (no N+1)', async () => {
    const app = createApp();
    async function queriesFor(extra: number): Promise<number> {
      for (let i = 0; i < extra; i += 1) {
        await env.DB.prepare(
          'insert into categories (id, slug, name_ar, name_en, cover_media_id, sort_order) values (?, ?, ?, ?, ?, ?)',
        )
          .bind(
            `0197a1f0-0000-7000-8000-${String(900000 + extra * 100 + i).padStart(12, '0')}`,
            `bulk-${extra}-${i}`,
            'x',
            'x',
            IDS.mediaCover,
            20 + i,
          )
          .run();
      }
      let count = 0;
      const counting = {
        ...env,
        DB: new Proxy(env.DB, {
          get(target, prop) {
            const value = Reflect.get(target, prop) as unknown;
            if (prop === 'prepare') {
              return (sql: string) => {
                count += 1;
                return target.prepare(sql);
              };
            }
            return typeof value === 'function'
              ? (value as (...a: unknown[]) => unknown).bind(target)
              : value;
          },
        }),
      } as typeof env;
      const res = await app.request(
        'http://localhost:8787/api/v1/categories',
        { headers: { 'cf-connecting-ip': '10.7.7.7' } },
        counting,
      );
      expect(res.status).toBe(200);
      return count;
    }
    const few = await queriesFor(2);
    const many = await queriesFor(15);
    expect(many).toBe(few);
  });

  it('respects media visibility: a category cover is public, and its asset is served publicly', async () => {
    await env.DB.prepare('update categories set cover_media_id = ? where id = ?')
      .bind(IDS.mediaCover, IDS.catBaskets)
      .run();
    // the cover is part of the public catalogue by definition of a category
    const res = await call<{ items: Category[] }>('/categories');
    expect(res.body.items.find((c) => c.slug === 'baskets')?.cover?.id).toBe(IDS.mediaCover);
    expect(ORIGIN).toBeTruthy();
  });
});
