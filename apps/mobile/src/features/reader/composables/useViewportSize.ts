import { onBeforeUnmount, onMounted, reactive } from 'vue';

/** Visible viewport size, kept current on resize and orientation change (the selection toolbar needs it). */
export function useViewportSize() {
  const size = reactive({ width: 390, height: 844 });

  function update(): void {
    size.width = window.innerWidth;
    size.height = window.visualViewport?.height ?? window.innerHeight;
  }

  onMounted(() => {
    update();
    window.addEventListener('resize', update);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('resize', update);
  });

  return size;
}
