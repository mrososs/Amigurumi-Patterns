import { API_BASE_PATH } from '@amigurumi/contracts';
import { env } from '../app/env.ts';

/**
 * Admin sessions are `SameSite=Strict` cookies, so the browser only sends them on same-site requests.
 * Images of unpublished (draft) media are readable by administrators only, which means an <img> that points at the
 * API's own origin (for example workers.dev) would be answered with 404 when the dashboard is served from another site.
 *
 * `MediaRef.variants[].url` is an absolute URL built by the API. This helper keeps its path and query but moves it onto
 * the origin the dashboard talks to (`VITE_API_BASE_URL`), which in staging is the dashboard's own origin (dev proxy or
 * the admin proxy Worker). URLs that are not API media URLs (mock photos, external links) are returned unchanged.
 */
export function adminMediaUrl(url: string, base: string | undefined = env.apiBaseUrl): string {
  if (!base) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith(`${API_BASE_PATH}/media/`)) return url;
    return new URL(parsed.pathname + parsed.search, base).toString();
  } catch {
    return url;
  }
}
