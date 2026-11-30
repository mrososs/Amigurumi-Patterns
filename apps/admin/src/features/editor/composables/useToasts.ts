import { ref } from 'vue';

export interface Toast {
  id: number;
  tone: 'success' | 'error' | 'info';
  messageKey: string;
}

/** Editor-local toasts, announced politely to assistive technology and dismissed automatically. */
export function useToasts(duration = 5000) {
  const toasts = ref<Toast[]>([]);
  let next = 1;

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function push(tone: Toast['tone'], messageKey: string) {
    const id = next++;
    toasts.value = [...toasts.value, { id, tone, messageKey }];
    setTimeout(() => {
      dismiss(id);
    }, duration);
  }

  return { toasts, push, dismiss };
}
