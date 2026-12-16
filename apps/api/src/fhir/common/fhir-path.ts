/**
 * True for `/fhir` and `/fhir/...`, false for everything else, including
 * `/fhirfoo` and `/api/...`.
 *
 * Shared by FhirExceptionFilter and FhirContentTypeInterceptor, so both agree
 * on what counts as a FHIR route.
 */
export function isFhirPath(path: string): boolean {
  return path === '/fhir' || path.startsWith('/fhir/');
}
