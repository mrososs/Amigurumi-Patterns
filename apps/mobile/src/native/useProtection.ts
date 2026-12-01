import {
  computed,
  getCurrentInstance,
  onScopeDispose,
  toValue,
  watch,
  type ComputedRef,
  type MaybeRefOrGetter,
} from 'vue';
import { mayShowProtected, type ContentProtectionSnapshot } from './contentProtection.ts';
import { useNative } from './index.ts';

/**
 * Holds a named content-protection scope while `active` is true (default: while the component lives). Use it for anything
 * that shows pattern instructions outside a protected route: a full-screen image viewer, a bottom sheet, an overlay.
 * Acquiring again while a route scope is held is harmless (reference counted). The scope is released when `active`
 * turns false and when the component or effect scope is destroyed.
 *
 * Cached Ionic pages stay mounted when another page is in front of them: pass an `active` that follows the page being
 * visible, or the scope outlives what it protects.
 */
export function useProtectedScope(owner: string, active: MaybeRefOrGetter<boolean> = true): void {
  const service = useNative().contentProtection;
  const id = getCurrentInstance()?.uid;
  const name = id === undefined ? owner : `${owner}#${id}`;
  let release: (() => void) | null = null;

  const stop = watch(
    () => toValue(active),
    (on) => {
      if (on && release === null) release = service.acquire(name);
      else if (!on && release !== null) {
        release();
        release = null;
      }
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    stop();
    release?.();
    release = null;
  });
}

export interface ProtectionGate {
  snapshot: ComputedRef<ContentProtectionSnapshot>;
  /** Protected content may be rendered (native flag confirmed, or the browser where nothing can be enforced). */
  allowed: ComputedRef<boolean>;
  /** Native confirmation is still pending: show a skeleton, not the content. */
  checking: ComputedRef<boolean>;
  /** Native protection failed: show an error with Retry, never the content. */
  blocked: ComputedRef<boolean>;
  /** Native protection is confirmed. */
  enforced: ComputedRef<boolean>;
  /** Browser: nothing can be enforced. */
  webOnly: ComputedRef<boolean>;
  retry: () => Promise<ContentProtectionSnapshot>;
}

/** Reactive view of the protection state for screens that must withhold content until it is confirmed. */
export function useProtectionGate(): ProtectionGate {
  const service = useNative().contentProtection;
  const snapshot = service.state;
  const status = computed(() => snapshot.value.status);
  return {
    snapshot,
    allowed: computed(() => mayShowProtected(status.value)),
    checking: computed(() => status.value === 'idle'),
    blocked: computed(() => status.value === 'native-failed'),
    enforced: computed(() => status.value === 'native-enforced'),
    webOnly: computed(() => status.value === 'web-unsupported'),
    retry: () => service.retry(),
  };
}
