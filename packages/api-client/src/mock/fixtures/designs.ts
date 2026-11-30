import { type DesignSpec } from './design-types.ts';
import { ANIMAL_DESIGNS } from './designs-animals.ts';
import { BABY_AND_BASKET_DESIGNS } from './designs-baby-baskets.ts';
import { DOLL_DESIGNS } from './designs-dolls.ts';
import { SMALL_AND_UNPUBLISHED_DESIGNS } from './designs-small.ts';

export type { DesignSpec } from './design-types.ts';

/**
 * Every design, in a fixed order: a design index decides its pattern ids (see patternIdOf), so only append.
 * Index 0 is Ellie (long), 4 is Lumi (long), 14-17 are not published (draft, scheduled, archived, draft).
 */
export const DESIGNS: DesignSpec[] = [
  ...ANIMAL_DESIGNS,
  ...DOLL_DESIGNS,
  ...BABY_AND_BASKET_DESIGNS,
  ...SMALL_AND_UNPUBLISHED_DESIGNS,
];
