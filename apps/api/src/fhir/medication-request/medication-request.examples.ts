import type {
  Bundle,
  MedicationRequest as FhirMedicationRequest,
} from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';

/** Example JSON for Swagger. Fake data only. */

const EXAMPLE_ID = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER_ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';

/** What a client sends to POST /fhir/MedicationRequest. */
export const medicationRequestCreateExample: FhirMedicationRequest = {
  resourceType: 'MedicationRequest',
  status: 'active',
  intent: 'order',
  medicationCodeableConcept: { text: 'Amoxicillin 500 mg capsule' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  requester: { reference: `Practitioner/${PRACTITIONER_ID}` },
  encounter: { reference: `Encounter/${ENCOUNTER_ID}` },
  authoredOn: '2027-01-20T04:20:00Z',
  dosageInstruction: [
    {
      text: '1 capsule twice a day for 7 days',
      timing: {
        repeat: {
          frequency: 2,
          period: 1,
          periodUnit: 'd',
          timeOfDay: ['08:00:00', '20:00:00'],
          boundsPeriod: { start: '2027-01-21', end: '2027-01-27' },
        },
      },
      doseAndRate: [{ doseQuantity: { value: 1, unit: 'capsule' } }],
    },
  ],
};

/** What the server returns. */
export const medicationRequestExample: FhirMedicationRequest = {
  ...medicationRequestCreateExample,
  id: EXAMPLE_ID,
  meta: { versionId: '1', lastUpdated: '2027-01-20T04:20:10.000Z' },
};

/** What a doctor sends to stop it: what they read, with another status. */
export const medicationRequestStopExample: FhirMedicationRequest = {
  ...medicationRequestExample,
  status: 'stopped',
};

export const medicationRequestBundleExample: Bundle<FhirMedicationRequest> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/MedicationRequest?status=active&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/MedicationRequest/${EXAMPLE_ID}`,
      resource: medicationRequestExample,
      search: { mode: 'match' },
    },
  ],
};

export const badRequestExample = outcomeExample(
  'invalid',
  'dosageInstruction.0.timing.repeat.timeOfDay: needs as many times as frequency',
);

export const conflictExample = outcomeExample(
  'conflict',
  'The prescription was changed by someone else. Read it again.',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `MedicationRequest/${EXAMPLE_ID} not found`,
);
