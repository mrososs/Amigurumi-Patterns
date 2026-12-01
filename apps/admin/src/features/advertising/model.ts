import {
  AdPlacementInputSchema,
  AdSlotSchema,
  type AdPlacement,
  type AdSlot,
} from '@amigurumi/contracts';

export const SLOTS: readonly AdSlot[] = AdSlotSchema.options;

/** Message-key suffix of a slot (vue-i18n keys avoid hyphens). */
export function slotKey(
  slot: AdSlot,
): 'homeBetweenSections' | 'exploreGrid' | 'readerBetweenSections' {
  if (slot === 'home-between-sections') return 'homeBetweenSections';
  if (slot === 'explore-grid') return 'exploreGrid';
  return 'readerBetweenSections';
}

export interface PlacementForm {
  slot: AdSlot;
  format: 'banner' | 'native';
  adUnitId: string;
  testMode: boolean;
  enabled: boolean;
  everyNth: number;
  reservedHeight: number;
}

export type PlacementField = 'adUnitId' | 'everyNth' | 'reservedHeight';

/** Starting values for a slot that has no placement yet. Test mode stays ON until an owner turns it off. */
export function defaultPlacement(slot: AdSlot): PlacementForm {
  return {
    slot,
    format: 'native',
    adUnitId: '',
    testMode: true,
    enabled: false,
    everyNth: 6,
    reservedHeight: 96,
  };
}

export function placementToForm(placement: AdPlacement): PlacementForm {
  return {
    slot: placement.slot,
    format: placement.format,
    adUnitId: placement.adUnitId,
    testMode: placement.testMode,
    enabled: placement.enabled,
    everyNth: placement.everyNth ?? 6,
    reservedHeight: placement.reservedHeight,
  };
}

/** `everyNth` only applies to the Explore grid; other slots send `null`. */
export function placementInput(form: PlacementForm) {
  return {
    slot: form.slot,
    provider: 'admob' as const,
    format: form.format,
    adUnitId: form.adUnitId.trim(),
    testMode: form.testMode,
    enabled: form.enabled,
    everyNth: form.slot === 'explore-grid' ? Math.trunc(form.everyNth) : null,
    reservedHeight: Math.trunc(form.reservedHeight),
  };
}

export function validatePlacement(form: PlacementForm): Partial<Record<PlacementField, true>> {
  const parsed = AdPlacementInputSchema.safeParse(placementInput(form));
  const errors: Partial<Record<PlacementField, true>> = {};
  if (parsed.success) return errors;
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (field === 'adUnitId' || field === 'everyNth' || field === 'reservedHeight')
      errors[field] = true;
  }
  return errors;
}
