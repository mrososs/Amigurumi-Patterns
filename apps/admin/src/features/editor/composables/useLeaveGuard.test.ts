import { describe, expect, it, vi } from 'vitest';
import { createLeaveGuard } from './useLeaveGuard.ts';

describe('unsaved-changes guard', () => {
  it('lets the router leave without asking when there is nothing to lose', async () => {
    const confirmLeave = vi.fn(() => Promise.resolve(false));
    const guard = createLeaveGuard({ isDirty: () => false, confirmLeave });
    expect(await guard.check()).toBe(true);
    expect(confirmLeave).not.toHaveBeenCalled();
  });

  it('asks when dirty and follows the answer', async () => {
    const answers = [false, true];
    const confirmLeave = vi.fn(() => Promise.resolve(answers.shift() ?? false));
    const guard = createLeaveGuard({ isDirty: () => true, confirmLeave });
    expect(await guard.check()).toBe(false);
    expect(await guard.check()).toBe(true);
    expect(confirmLeave).toHaveBeenCalledTimes(2);
  });

  it('prompts the browser on reload or tab close only when dirty', () => {
    let dirty = false;
    const guard = createLeaveGuard({
      isDirty: () => dirty,
      confirmLeave: () => Promise.resolve(true),
    });

    const clean = new Event('beforeunload', { cancelable: true });
    guard.beforeUnload(clean);
    expect(clean.defaultPrevented).toBe(false);

    dirty = true;
    const unsaved = new Event('beforeunload', { cancelable: true });
    guard.beforeUnload(unsaved);
    expect(unsaved.defaultPrevented).toBe(true);
  });
});
