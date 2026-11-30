/** Case-insensitive match of the shared token search against any of the given fields. An empty query matches all. */
export function matchesQuery(query: string, ...fields: (string | number | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  return fields.some(
    (field) => field !== undefined && String(field).toLowerCase().includes(needle),
  );
}
