import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { AdPlacement, AdSlot } from '@amigurumi/contracts';

/**
 * Enabled ad placements from `/config/ads`. No ad network is wired up yet: every placement renders the
 * labelled prototype placeholder at its reserved height (see AdSlot).
 */
export function useAdPlacements() {
  const query = useApiQuery('getAdConfig');
  const placements = computed<AdPlacement[]>(() =>
    (query.data.value?.items ?? []).filter((p) => p.enabled),
  );
  function forSlot(slot: AdSlot): AdPlacement | undefined {
    return placements.value.find((p) => p.slot === slot);
  }
  return { placements, forSlot, query };
}
