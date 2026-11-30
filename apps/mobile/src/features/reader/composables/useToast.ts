import { ref } from 'vue';

/** One bottom toast at a time (`ion-toast` is bound to `open` / `message`). */
export function useToast() {
  const open = ref(false);
  const message = ref('');
  const tone = ref<'info' | 'error'>('info');

  function show(text: string, kind: 'info' | 'error' = 'info'): void {
    message.value = text;
    tone.value = kind;
    open.value = true;
  }

  return { open, message, tone, show };
}

export type Toast = ReturnType<typeof useToast>;
