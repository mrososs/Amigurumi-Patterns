import { onScopeDispose, ref, watch, type Ref } from 'vue';

/**
 * A copy of `source` that follows it after `delay` ms without a change. Used for search so the server is asked once the
 * reader stops typing, not on every key. `flush()` applies the latest value at once (Enter, clear).
 */
export function useDebouncedValue<T>(source: Ref<T>, delay = 300) {
  const value = ref(source.value) as Ref<T>;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  function flush(): void {
    cancel();
    value.value = source.value;
  }

  watch(source, () => {
    cancel();
    timer = setTimeout(flush, delay);
  });
  onScopeDispose(cancel);
  return { value, flush };
}
