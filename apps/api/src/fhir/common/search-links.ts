export interface SearchLinkOptions {
  /** Absolute FHIR base URL, e.g. `http://localhost:3001/fhir`. */
  baseUrl: string;
  /** e.g. `Patient`. */
  resourceType: string;
  /** The [key, value] pairs the search really used (unknown params left out). */
  applied: [string, string][];
  count: number;
  offset: number;
  /** Matches across all pages. */
  total: number;
}

export interface SearchLinks {
  selfUrl: string;
  /** Only when there are more results after this page. */
  nextUrl?: string;
}

/**
 * The Bundle's `self` and `next` URLs. https://hl7.org/fhir/R4/http.html#paging
 *
 * - `self` repeats the search as the server understood it: applied params
 *   plus the actual `_count`/`_offset`, so a client can see what was used.
 * - `next` is the same search one page further. The client just follows it;
 *   it never needs to compute offsets itself.
 */
export function buildSearchLinks(options: SearchLinkOptions): SearchLinks {
  const { count, offset, total } = options;
  const selfUrl = searchUrl(options, offset);
  // count 0 = "total only": there are no pages to walk through.
  const hasNext = count > 0 && offset + count < total;
  return hasNext
    ? { selfUrl, nextUrl: searchUrl(options, offset + count) }
    : { selfUrl };
}

function searchUrl(options: SearchLinkOptions, offset: number): string {
  // URLSearchParams handles encoding (spaces, '&', and ':' → %3A, which
  // clients decode back to `family:exact`).
  const params = new URLSearchParams(options.applied);
  params.set('_count', String(options.count));
  params.set('_offset', String(offset));
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  return `${baseUrl}/${options.resourceType}?${params.toString()}`;
}
