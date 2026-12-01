import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { LicenseStatus } from '@amigurumi/contracts';

const PENDING: LicenseStatus[] = ['pending-confirmation', 'licence-check', 'blocked'];

/**
 * Photos whose licence is not confirmed. Only `confirmed` photos may go live in production, so the patterns list
 * warns about patterns that cover themselves with one of these.
 */
export function useUnconfirmedMedia() {
  const [pending, check, blocked] = PENDING.map((license) =>
    useApiQuery('adminListMedia', { query: { license, pageSize: 100 } }),
  );

  const ids = computed(() => {
    const found = new Set<string>();
    for (const q of [pending, check, blocked]) {
      for (const asset of q?.data.value?.items ?? []) found.add(asset.id);
    }
    return found;
  });
  const total = computed(() =>
    [pending, check, blocked].reduce((sum, q) => sum + (q?.data.value?.total ?? 0), 0),
  );

  return { ids, total };
}
