import type { Bundle, Patient as FhirPatient } from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';

/**
 * Example JSON for Swagger (see patient.controller.ts).
 *
 * Swagger can't read the shape of FhirPatient: it is a TypeScript interface,
 * and interfaces are erased at compile time. So we show examples instead.
 * Typed with fhirtypes, so the compiler checks the examples are valid FHIR.
 * Fake data only.
 */

const EXAMPLE_ID = '3f2b8c1e-5a7d-4e2f-9b1a-6c4d8e2f1a3b';

/** What a client sends to POST /fhir/Patient (no id, no meta). */
export const patientCreateExample: FhirPatient = {
  resourceType: 'Patient',
  name: [{ use: 'official', family: 'Rahman', given: ['Ayesha'] }],
  gender: 'female',
  birthDate: '1992-03-14',
};

/** What the server returns: server-assigned id and meta. */
export const patientExample: FhirPatient = {
  ...patientCreateExample,
  id: EXAMPLE_ID,
  meta: { versionId: '1', lastUpdated: '2026-12-17T09:30:00.000Z' },
};

/** What a client sends to PUT /fhir/Patient/:id (id must match the URL). */
export const patientUpdateExample: FhirPatient = {
  ...patientCreateExample,
  id: EXAMPLE_ID,
  telecom: [{ system: 'phone', value: '+880 1700-000000', use: 'mobile' }],
};

export const patientBundleExample: Bundle<FhirPatient> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/Patient?family=rah&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/Patient/${EXAMPLE_ID}`,
      resource: patientExample,
      search: { mode: 'match' },
    },
  ],
};

/** Real output of patientSchema for a body with three problems. */
export const badRequestExample = outcomeExample(
  'invalid',
  'name.0: needs a family or a given name',
  'gender: Invalid option: expected one of "male"|"female"|"other"|"unknown"',
  'birthDate: must be a real date as YYYY, YYYY-MM or YYYY-MM-DD',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `Patient/${EXAMPLE_ID} not found`,
);
