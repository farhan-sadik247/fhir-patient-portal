import type {
  Bundle,
  Practitioner as FhirPractitioner,
} from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';

/** Example JSON for Swagger. Fake data only. */

const EXAMPLE_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

/** What a client sends to PUT /fhir/Practitioner/:id. */
export const practitionerUpdateExample: FhirPractitioner = {
  resourceType: 'Practitioner',
  id: EXAMPLE_ID,
  active: true,
  name: [{ family: 'Karim', given: ['Nusrat'], prefix: ['Dr.'] }],
  telecom: [{ system: 'email', value: 'dr.nusrat@example.com' }],
  qualification: [{ code: { text: 'MBBS, FCPS (Medicine)' } }],
};

/** What the server returns. */
export const practitionerExample: FhirPractitioner = {
  ...practitionerUpdateExample,
  meta: { versionId: '2', lastUpdated: '2026-12-18T09:30:00.000Z' },
};

export const practitionerBundleExample: Bundle<FhirPractitioner> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/Practitioner?name=kar&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/Practitioner/${EXAMPLE_ID}`,
      resource: practitionerExample,
      search: { mode: 'match' },
    },
  ],
};

export const badRequestExample = outcomeExample(
  'invalid',
  'name: needs at least one name',
  'qualification.0.code: needs a text or a coding',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `Practitioner/${EXAMPLE_ID} not found`,
);
