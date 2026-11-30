import type { Mirror, MessageTree } from '../types.ts';

export const en = {} satisfies MessageTree;

/** Compile-time parity: `ar` must have exactly the keys of `en`. */
// eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type -- empty until the feature adds messages
export const ar: Mirror<typeof en> = {};
