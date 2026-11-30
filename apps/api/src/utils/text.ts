/**
 * Search normalisation applied to both the stored text and the query:
 * NFKC, lower-case, strip Arabic diacritics and tatweel, unify alef / yeh / teh-marbuta forms, collapse whitespace.
 */
export function normalizeSearch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}
