import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useNative, type ContentProtectionState } from '../../../native/index.ts';

/**
 * Applies native content protection while a `protected` pattern is open and reports the REAL state, so the reader can be
 * honest: on the web `supported` is false, which the page shows as "deterrent only, screenshot blocking comes with the
 * Android app". Copy and share are blocked in the UI either way (a deterrent, not a guarantee).
 */
export function useContentProtection(isProtected: Ref<boolean>) {
  const service = useNative().contentProtection;
  const state = ref<ContentProtectionState>(service.getState());

  async function apply(): Promise<void> {
    state.value = isProtected.value ? await service.enable() : await service.disable();
  }

  async function release(): Promise<void> {
    state.value = await service.disable();
  }

  watch(isProtected, () => void apply(), { immediate: true });
  onBeforeUnmount(() => void service.disable());

  return { state, apply, release };
}
