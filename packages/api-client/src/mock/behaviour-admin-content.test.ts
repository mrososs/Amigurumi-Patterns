import { mockPutUpload } from './upload.ts';
import { imageBlob } from './testkit.ts';
import { describe, expect, it } from 'vitest';
import { createKit, expectApiError, idOf, signInAdmin } from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');

describe('admin taxonomy and media', () => {
  it('refuses to delete a category that still has patterns (409) and deletes an empty one', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const [first] = [...kit.db.categories.keys()];
    await expectApiError(
      kit.client.call('adminDeleteCategory', { params: { id: first ?? '' } }),
      'conflict',
      409,
    );
    const empty = await kit.client.call('adminCreateCategory', {
      body: {
        slug: 'temp',
        name: { ar: 'مؤقت', en: 'Temp' },
        description: null,
        coverMediaId: null,
        sortOrder: 9,
      },
    });
    await kit.client.call('adminDeleteCategory', { params: { id: empty.id } });
    await expectApiError(
      kit.client.call('adminCreateCategory', {
        body: {
          slug: 'baskets',
          name: { ar: 'س', en: 'Dup' },
          description: null,
          coverMediaId: null,
          sortOrder: 1,
        },
      }),
      'conflict',
      409,
    );
  });

  it('refuses to delete media that is in use (409) and deletes an unused asset', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const used = kit.db.patterns.get(ELLIE)?.coverMediaId ?? '';
    await expectApiError(
      kit.client.call('adminDeleteMedia', { params: { id: used } }),
      'conflict',
      409,
    );
    const media = await kit.client.call('adminListMedia', { query: { pageSize: 100 } });
    expect(media.items.find((m) => m.id === used)?.usageCount).toBeGreaterThan(0);
    const blocked = await kit.client.call('adminListMedia', { query: { license: 'blocked' } });
    expect(blocked.items).toHaveLength(1);
    const target = blocked.items[0];
    expect(target?.usageCount).toBe(0);
    await kit.client.call('adminDeleteMedia', { params: { id: target?.id ?? '' } });
  });

  it('uploads media in two steps and lists the new asset', async () => {
    const kit = createKit();
    await signInAdmin(kit, 'editor');
    const target = await kit.client.call('adminCreateMediaUpload', {
      body: { fileName: 'my-photo.jpg', mimeType: 'image/jpeg', bytes: 5000 },
    });
    expect(target.method).toBe('PUT');
    const put = await mockPutUpload(
      target.uploadUrl,
      target.headers,
      imageBlob(5000, 'image/jpeg'),
    );
    expect(put.ok).toBe(true);
    const asset = await kit.client.call('adminCompleteMediaUpload', {
      params: { id: target.mediaId },
      body: { altText: { en: 'Mine' }, licenseStatus: 'pending-confirmation', licenseSource: 'Me' },
    });
    expect(asset.fileName).toBe('my-photo.jpg');
    await expectApiError(
      kit.client.call('adminCompleteMediaUpload', {
        params: { id: target.mediaId },
        body: { altText: {}, licenseStatus: 'confirmed', licenseSource: 'Me' },
      }),
      'conflict',
      409,
    );
    const list = await kit.client.call('adminListMedia', { query: { search: 'my-photo' } });
    expect(list.total).toBe(1);
  });

  it('deleting a pattern removes the favourites and notes that pointed at it', async () => {
    const kit = createKit();
    await signInAdmin(kit);
    await kit.client.call('adminDeletePattern', { params: { id: ELLIE } });
    expect(kit.db.favorites.some((f) => f.patternId === ELLIE)).toBe(false);
    expect(kit.db.notes.some((n) => n.patternId === ELLIE)).toBe(false);
  });
});
