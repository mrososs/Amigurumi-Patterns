const has = (o: Record<string, unknown>, ...keys: string[]): boolean => keys.every((k) => k in o);

/**
 * Removes the optional fields that contract update 1 added, so the mock can answer like an older server
 * (`legacyShapes: true`). Objects are recognised by their key sets, which are distinctive per schema:
 * a `MediaRef` loses `licenseStatus`, a `Category` loses `cover`, a `PatternDetail` loses `favorited`.
 * Mutates and returns the value (the transport hands it an already cloned body).
 */
export function toLegacyShape(value: unknown): unknown {
  if (Array.isArray(value)) {
    for (const item of value) toLegacyShape(item);
    return value;
  }
  if (typeof value !== 'object' || value === null) return value;
  const record = value as Record<string, unknown>;
  for (const child of Object.values(record)) toLegacyShape(child);
  if (has(record, 'id', 'width', 'height', 'variants', 'placeholder', 'altText')) {
    delete record.licenseStatus;
  }
  if (has(record, 'slug', 'name', 'coverMediaId', 'sortOrder', 'patternCount')) delete record.cover;
  if (has(record, 'article', 'category', 'tags', 'media')) delete record.favorited;
  return record;
}
