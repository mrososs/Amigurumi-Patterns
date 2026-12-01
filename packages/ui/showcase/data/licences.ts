import type { AssetStatus } from '../../src/index.ts';
import type { StringKey } from '../i18n.ts';

/** Status vocabulary of docs/design/ASSETS.md and its release rule. */
export const ASSET_STATUSES: readonly AssetStatus[] = [
  'confirmed',
  'pending-confirmation',
  'licence-check',
  'blocked',
];

export const STATUS_TONE: Record<AssetStatus, 'sage' | 'apricot' | 'warning' | 'error'> = {
  confirmed: 'sage',
  'pending-confirmation': 'apricot',
  'licence-check': 'warning',
  blocked: 'error',
};

export const STATUS_MEANING: Record<AssetStatus, StringKey> = {
  confirmed: 'status_confirmed_meaning',
  'pending-confirmation': 'status_pending_meaning',
  'licence-check': 'status_licence_meaning',
  blocked: 'status_blocked_meaning',
};

export const STATUS_RULE: Record<AssetStatus, StringKey> = {
  confirmed: 'status_confirmed_rule',
  'pending-confirmation': 'status_pending_rule',
  'licence-check': 'status_licence_rule',
  blocked: 'status_blocked_rule',
};

/** Documented in ASSETS.md but deliberately absent from the typed register, so it can never be rendered. */
export const BLOCKED_FILE = 'photos/BLOCKED-badr-anis-hero-watermarked.jpg';
