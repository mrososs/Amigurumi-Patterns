import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/** Live viewport width, for the breakpoint indicator. */
export function useViewportWidth(): Ref<number> {
  const width = ref(typeof window === 'undefined' ? 0 : window.innerWidth);
  const update = (): void => {
    width.value = window.innerWidth;
  };
  onMounted(() => {
    update();
    window.addEventListener('resize', update);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('resize', update);
  });
  return width;
}
