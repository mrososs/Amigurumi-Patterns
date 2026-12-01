import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { AdPlacement, AdSlot } from '@amigurumi/contracts';
import { env } from '../../app/env.ts';

/**
 * Enabled ad placements from `/config/ads`.
 *
 * No ad network (AdMob) is wired up yet. In prototype (mock) mode every placement renders the labelled placeholder
 * at its reserved height so the layout can be reviewed (see AdSlot). Against a real API (local or staging) nothing
 * is shown: a fake advertisement in a client build would be misleading. The slots appear once AdMob is integrated.
 */
export function useAdPlacements() {
  const query = useApiQuery('getAdConfig');
  const placements = computed<AdPlacement[]>(() =>
    env.apiMode === 'mock' ? (query.data.value?.items ?? []).filter((p) => p.enabled) : [],
  );
  function forSlot(slot: AdSlot): AdPlacement | undefined {
    return placements.value.find((p) => p.slot === slot);
  }
  return { placements, forSlot, query };
}
