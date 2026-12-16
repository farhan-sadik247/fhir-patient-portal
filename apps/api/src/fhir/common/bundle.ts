import type { Bundle, BundleLink, Resource } from '@medplum/fhirtypes';

export interface BuildBundleOptions {
  /** Absolute FHIR base URL, e.g. `http://localhost:3001/fhir`. Used for each entry's `fullUrl`. */
  baseUrl: string;
  /** Number of matches across ALL pages, not just this one. */
  total: number;
  /** URL of the search that produced this page. */
  selfUrl: string;
  /** URL of the next page; leave out on the last page. */
  nextUrl?: string;
}

/**
 * Wraps search results in a FHIR `Bundle` of type `searchset`.
 * See https://hl7.org/fhir/R4/bundle.html and https://hl7.org/fhir/R4/search.html#bundle
 *
 * Generic: `buildBundle(patients, ...)` returns `Bundle<Patient>`, so
 * `bundle.entry[0].resource` is typed as a Patient, not as any resource.
 */
export function buildBundle<T extends Resource>(
  resources: T[],
  options: BuildBundleOptions,
): Bundle<T> {
  const baseUrl = options.baseUrl.replace(/\/$/, ''); // tolerate a trailing slash

  const link: BundleLink[] = [{ relation: 'self', url: options.selfUrl }];
  if (options.nextUrl) {
    link.push({ relation: 'next', url: options.nextUrl });
  }

  return {
    resourceType: 'Bundle',
    type: 'searchset',
    total: options.total,
    link,
    entry: resources.map((resource) => {
      // Every stored resource has an id. A missing one is a bug in our code
      // (a mapper forgot it), not bad client input, so fail loudly.
      if (!resource.id) {
        throw new Error(
          `Cannot add a ${resource.resourceType} without an id to a Bundle`,
        );
      }
      return {
        fullUrl: `${baseUrl}/${resource.resourceType}/${resource.id}`,
        resource,
        // 'match' = this entry matched the search (vs 'include', added by _include).
        search: { mode: 'match' },
      };
    }),
  };
}
