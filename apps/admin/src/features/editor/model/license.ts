import type { LicenseStatus } from '@amigurumi/contracts';

export type BadgeTone = 'neutral' | 'primary' | 'sage' | 'apricot' | 'error';

/** Badge colour of a licence status: confirmed is calm, anything needing attention is warm, blocked is an error. */
export function licenseTone(status: LicenseStatus | 'unknown'): BadgeTone {
  switch (status) {
    case 'confirmed':
      return 'sage';
    case 'blocked':
      return 'error';
    case 'unknown':
    case 'pending-confirmation':
    case 'licence-check':
      return 'apricot';
  }
}
