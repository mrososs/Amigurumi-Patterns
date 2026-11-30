import type { ErrorCode, OperationId } from '@amigurumi/contracts';

/** What a fault does to a call: answer with an API error, or fail like a dropped connection. */
export type FaultCode = ErrorCode | 'network';

interface Fault {
  code: FaultCode;
  /** `Infinity` until cleared. */
  remaining: number;
}

const faults = new Map<OperationId | '*', Fault>();

/**
 * Developer toggles to exercise a screen's error states without a backend.
 * Faults are global to the page (shared by every mock transport) and are consumed by the next call(s).
 *
 * ```ts
 * MockFaults.failNext('getPattern', 'unavailable'); // next call answers 503
 * MockFaults.failNext('listPatterns', 'network', 2); // next two calls look like a dropped connection
 * MockFaults.failAll('*', 'rate_limited'); // every call until `clear()`
 * ```
 */
export const MockFaults = {
  failNext(operationId: OperationId | '*', code: FaultCode, times = 1): void {
    faults.set(operationId, { code, remaining: times });
  },
  failAll(operationId: OperationId | '*', code: FaultCode): void {
    faults.set(operationId, { code, remaining: Infinity });
  },
  clear(operationId?: OperationId | '*'): void {
    if (operationId) faults.delete(operationId);
    else faults.clear();
  },
  /** Pending faults, for debugging panels. */
  pending(): { operationId: string; code: FaultCode; remaining: number }[] {
    return [...faults].map(([operationId, f]) => ({
      operationId,
      code: f.code,
      remaining: f.remaining,
    }));
  },
};

/** Consumes one use of the fault registered for this operation (or `*`), if any. */
export function takeFault(operationId: OperationId): FaultCode | null {
  for (const key of [operationId, '*'] as const) {
    const fault = faults.get(key);
    if (!fault) continue;
    fault.remaining -= 1;
    if (fault.remaining <= 0) faults.delete(key);
    return fault.code;
  }
  return null;
}
