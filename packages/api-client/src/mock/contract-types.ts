import type { z } from 'zod';
import type {
  AdPlacementInputSchema,
  BroadcastInputSchema,
  BroadcastSchema,
  NotificationPreferencesSchema,
} from '@amigurumi/contracts';

// The contracts package exports these schemas but not their inferred types.
export type Broadcast = z.infer<typeof BroadcastSchema>;
export type BroadcastInput = z.infer<typeof BroadcastInputSchema>;
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;
export type AdPlacementInput = z.infer<typeof AdPlacementInputSchema>;
