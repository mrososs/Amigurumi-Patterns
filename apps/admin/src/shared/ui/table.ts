import type { ColumnDef, ColumnMeta, RowData } from '@tanstack/vue-table';

declare module '@tanstack/vue-table' {
  // The generics must match the library declaration for the augmentation to merge.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Header renders a sort button and the table emits `sort` with the column id. */
    sortable?: boolean;
    /** Cells align to the inline end (numbers, actions). */
    end?: boolean;
    /** Cells render as `<th scope="row">`: the row's identifying cell. */
    rowHeader?: boolean;
    /** CSS width of the column. */
    width?: string;
    /** Header text is hidden visually but kept for screen readers (action columns). */
    hideHeader?: boolean;
  }
}

/**
 * A display column. Cells are supplied by the table's `cell-<id>` slots, so a column is just an id,
 * a (translated) header and layout hints.
 */
export function col<T extends RowData>(
  id: string,
  header: string,
  meta: ColumnMeta<T, unknown> = {},
): ColumnDef<T> {
  return { id, header, meta };
}

/** Server-side sort state: which column and which way. */
export interface SortState {
  id: string;
  desc: boolean;
}

/** Pages to show in a pager: first, last, the current page and its neighbours, with `null` for gaps. */
export function pageWindow(current: number, last: number): (number | null)[] {
  if (last <= 1) return [1];
  const wanted = new Set<number>([1, last, current - 1, current, current + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  let previous = 0;
  for (const page of pages) {
    if (page - previous > 1) out.push(null);
    out.push(page);
    previous = page;
  }
  return out;
}
