import { readonly, ref } from 'vue';

export type ToastKind = 'success' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const items = ref<ToastItem[]>([]);
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

const LIFETIME: Record<ToastKind, number> = { success: 4500, error: 8000 };

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  items.value = items.value.filter((t) => t.id !== id);
}

export function pushToast(kind: ToastKind, message: string): number {
  const id = nextId++;
  items.value = [...items.value, { id, kind, message }].slice(-4);
  timers.set(
    id,
    setTimeout(() => {
      dismissToast(id);
    }, LIFETIME[kind]),
  );
  return id;
}

export function clearToasts(): void {
  for (const id of [...timers.keys()]) dismissToast(id);
  items.value = [];
}

/** App-wide toast queue. `ToastHost` (mounted once in the layout) renders it. */
export function useToast() {
  return {
    toasts: readonly(items),
    success: (message: string) => pushToast('success', message),
    error: (message: string) => pushToast('error', message),
    dismiss: dismissToast,
  };
}
