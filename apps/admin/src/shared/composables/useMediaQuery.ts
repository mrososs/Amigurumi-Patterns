import { onScopeDispose, ref, type Ref } from 'vue';

/** Reactive `matchMedia`. Defaults to `fallback` where the API is missing (tests, SSR). */
export function useMediaQuery(query: string, fallback = true): Ref<boolean> {
  const matches = ref(fallback);
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return matches;

  const list = window.matchMedia(query);
  matches.value = list.matches;
  const onChange = (event: MediaQueryListEvent) => {
    matches.value = event.matches;
  };
  list.addEventListener('change', onChange);
  onScopeDispose(() => {
    list.removeEventListener('change', onChange);
  });
  return matches;
}
