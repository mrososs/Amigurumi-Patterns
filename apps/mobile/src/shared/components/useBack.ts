import { useIonRouter } from '@ionic/vue';

/** Back navigation that still works when the page was opened directly (deep link, reload). */
export function useBack(fallback = '/tabs/home'): () => void {
  const ionRouter = useIonRouter();
  return () => {
    if (ionRouter.canGoBack()) ionRouter.back();
    else ionRouter.navigate(fallback, 'back', 'replace');
  };
}
