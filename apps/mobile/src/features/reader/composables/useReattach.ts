import { computed, ref, watch, type Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type { AnnotationEntry } from '../lib/annotations.ts';

const ID = /^[0-9a-f-]{36}$/i;

/**
 * Re-attach mode. The notes list sends the reader here with `?reattach=<annotation id>` for an orphaned note (its text was
 * edited away). The next text selection can then be attached to that note: same id, new anchor.
 * The mode only exists while the annotation does, so a stale link does nothing.
 */
export function useReattach(options: {
  patternId: Ref<string>;
  route: RouteLocationNormalizedLoaded;
  router: Router;
  find: (id: string) => AnnotationEntry | undefined;
}) {
  const requested = ref<string | null>(null);

  // `useRoute()` can describe another page while this one is cached: only read the query on this pattern's own route.
  watch(
    () => [options.route.path, options.route.query.reattach] as const,
    ([path, value]) => {
      if (path !== `/pattern/${options.patternId.value}`) return;
      requested.value = typeof value === 'string' && ID.test(value) ? value : null;
    },
    { immediate: true },
  );

  const entry = computed(() => (requested.value ? options.find(requested.value) : undefined));
  /** The annotation being re-attached, or `null` when not in re-attach mode. */
  const id = computed(() => (entry.value ? requested.value : null));
  const banner = computed(() => (entry.value ? { kind: entry.value.kind } : null));

  /** Leave the mode (done or cancelled) and drop the query parameter. */
  function finish(): void {
    requested.value = null;
    void options.router.replace({ path: options.route.path, query: {} });
  }

  return { id, banner, finish };
}
