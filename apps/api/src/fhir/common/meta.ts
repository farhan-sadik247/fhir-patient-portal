import type { Meta } from '@medplum/fhirtypes';

/**
 * Builds the `meta` block every resource we return carries.
 *
 * The database stores the version as a number and the time as a Date;
 * FHIR wants both as strings: `versionId: "3"`, `lastUpdated: "2026-...Z"`.
 * See https://hl7.org/fhir/R4/resource.html#Meta
 */
export function buildMeta(version: number, lastUpdated: Date): Meta {
  return {
    versionId: String(version),
    lastUpdated: lastUpdated.toISOString(),
  };
}
