import { nextTick, reactive } from 'vue';

export const PAGES = ['colour', 'typography', 'layout', 'components', 'article', 'assets'] as const;
export type PageName = (typeof PAGES)[number];

export interface Route {
  page: PageName;
  /** Element id to scroll to inside the page, e.g. `comp-forms`. */
  anchor: string;
}

function isPage(value: string | undefined): value is PageName {
  return value !== undefined && (PAGES as readonly string[]).includes(value);
}

/** `#/components/comp-forms` -> `{ page: 'components', anchor: 'comp-forms' }`. Unknown hashes fall back to colour. */
export function parseHash(hash: string): Route {
  const [page, anchor = ''] = hash.replace(/^#\/?/u, '').split('/');
  return { page: isPage(page) ? page : 'colour', anchor };
}

export const route = reactive<Route>(
  parseHash(typeof location === 'undefined' ? '' : location.hash),
);

export function pageHref(page: PageName): string {
  return `#/${page}`;
}

function sync(): void {
  if (location.hash !== '' && !location.hash.startsWith('#/')) return;
  const next = parseHash(location.hash);
  const pageChanged = next.page !== route.page;
  route.page = next.page;
  route.anchor = next.anchor;
  void nextTick(() => {
    const target = next.anchor ? document.getElementById(next.anchor) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else if (pageChanged) window.scrollTo({ top: 0 });
  });
}

export function startRouter(): void {
  window.addEventListener('hashchange', sync);
  sync();
}
