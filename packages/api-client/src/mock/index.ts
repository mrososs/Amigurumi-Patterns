import type { Transport } from '../types.ts';
import { fail } from './types.ts';

export * from './types.ts';

export interface MockTransportOptions {
  /** Artificial latency in ms so loading states are visible. Tests pass 0. */
  latency?: number;
}

/**
 * PLACEHOLDER. The complete in-browser adapter (fixtures + one handler per operation) replaces this file.
 * Until then every call answers `503 unavailable`.
 */
export function createMockTransport(_options: MockTransportOptions = {}): Transport {
  return () => {
    const reply = fail('unavailable', 'Mock adapter not implemented yet');
    return Promise.resolve({ status: reply.status, body: reply.body });
  };
}
