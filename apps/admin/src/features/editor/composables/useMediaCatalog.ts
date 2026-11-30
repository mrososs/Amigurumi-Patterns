import { ref, shallowRef } from 'vue';
import { isApiClientError, type ApiClient } from '@amigurumi/api-client';
import type { LicenseStatus, MediaAsset, MediaRef } from '@amigurumi/contracts';

const PAGE_SIZE = 24;

/** The delivery shape the renderer needs. Assets without any delivery variant cannot be shown. */
export function assetToRef(asset: MediaAsset): MediaRef | null {
  const [first, ...rest] = asset.variants;
  if (!first) return null;
  return {
    id: asset.id,
    width: asset.width,
    height: asset.height,
    variants: [first, ...rest],
    placeholder: null,
    altText: asset.altText,
  };
}

/**
 * Media the editor knows about: delivery refs (for the editor and the live preview, same shape as
 * `PatternDetail.media`) and licence status (for the picker badge and the publish checklist).
 */
export function createMediaRegistry() {
  const refs = ref<Record<string, MediaRef>>({});
  const licenses = ref<Record<string, LicenseStatus>>({});
  const assets = ref<Record<string, MediaAsset>>({});

  function register(list: readonly MediaAsset[]) {
    const nextRefs: Record<string, MediaRef> = {};
    const nextLicenses: Record<string, LicenseStatus> = {};
    const nextAssets: Record<string, MediaAsset> = {};
    for (const asset of list) {
      nextLicenses[asset.id] = asset.license.status;
      nextAssets[asset.id] = asset;
      const ref = assetToRef(asset);
      if (ref) nextRefs[asset.id] = ref;
    }
    refs.value = { ...refs.value, ...nextRefs };
    licenses.value = { ...licenses.value, ...nextLicenses };
    assets.value = { ...assets.value, ...nextAssets };
  }

  return { refs, licenses, assets, register };
}

export type MediaRegistry = ReturnType<typeof createMediaRegistry>;

export interface MediaQuery {
  search: string;
  license: LicenseStatus | '';
}

/** Paged, filterable view of the media library for the picker. Every page is registered for the editor. */
export function useMediaCatalog(client: Pick<ApiClient, 'call'>, registry: MediaRegistry) {
  const items = shallowRef<MediaAsset[]>([]);
  const page = ref(0);
  const hasMore = ref(false);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  let token = 0;

  async function load(query: MediaQuery, reset: boolean) {
    const mine = ++token;
    const next = reset ? 1 : page.value + 1;
    loading.value = true;
    failed.value = false;
    try {
      const result = await client.call('adminListMedia', {
        query: {
          page: next,
          pageSize: PAGE_SIZE,
          ...(query.search.trim() ? { search: query.search.trim() } : {}),
          ...(query.license ? { license: query.license } : {}),
        },
      });
      if (mine !== token) return;
      registry.register(result.items);
      items.value = reset ? result.items : [...items.value, ...result.items];
      page.value = result.page;
      hasMore.value = result.hasMore;
      total.value = result.total;
    } catch (error) {
      if (mine !== token) return;
      failed.value = true;
      if (!isApiClientError(error)) throw error;
    } finally {
      if (mine === token) loading.value = false;
    }
  }

  return { items, hasMore, total, loading, failed, load };
}

/** First page of the library at editor start, so licence badges and the checklist know the common assets. */
export async function preloadMedia(
  client: Pick<ApiClient, 'call'>,
  registry: MediaRegistry,
): Promise<void> {
  try {
    const result = await client.call('adminListMedia', { query: { page: 1, pageSize: 100 } });
    registry.register(result.items);
  } catch {
    // Badges and the licence check degrade to "unknown"; the picker retries on open.
  }
}
