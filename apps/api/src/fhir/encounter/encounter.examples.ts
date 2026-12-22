import type { Bundle, Encounter as FhirEncounter } from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';

/** Example JSON for Swagger. Fake data only. */

const EXAMPLE_ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const APPOINTMENT_ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';

/** What a client sends to POST /fhir/Encounter. */
export const encounterCreateExample: FhirEncounter = {
  resourceType: 'Encounter',
  status: 'in-progress',
  class: {
    system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
    code: 'AMB',
    display: 'ambulatory',
  },
  subject: { reference: `Patient/${PATIENT_ID}` },
  participant: [
    { individual: { reference: `Practitioner/${PRACTITIONER_ID}` } },
  ],
  appointment: [{ reference: `Appointment/${APPOINTMENT_ID}` }],
  period: { start: '2027-01-20T04:05:00Z' },
  reasonCode: [{ text: 'High blood pressure follow-up' }],
};

/** What the server returns. */
export const encounterExample: FhirEncounter = {
  ...encounterCreateExample,
  id: EXAMPLE_ID,
  meta: { versionId: '1', lastUpdated: '2027-01-20T04:05:10.000Z' },
};

/** What a doctor sends to finish: what they read, now with an end time. */
export const encounterFinishExample: FhirEncounter = {
  ...encounterExample,
  status: 'finished',
  period: { start: '2027-01-20T04:05:00Z', end: '2027-01-20T04:23:00Z' },
};

export const encounterBundleExample: Bundle<FhirEncounter> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/Encounter?status=in-progress&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/Encounter/${EXAMPLE_ID}`,
      resource: encounterExample,
      search: { mode: 'match' },
    },
  ],
};

export const badRequestExample = outcomeExample(
  'invalid',
  'period.start: is required when in-progress or finished',
);

export const conflictExample = outcomeExample(
  'conflict',
  'This appointment already has an encounter',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `Encounter/${EXAMPLE_ID} not found`,
);
