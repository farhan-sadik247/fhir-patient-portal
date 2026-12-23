import type {
  Bundle,
  Observation as FhirObservation,
} from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';
import { BLOOD_PRESSURE, DIASTOLIC, LOINC, SYSTOLIC } from './loinc.js';

/** Example JSON for Swagger. Fake data only. */

const EXAMPLE_ID = '2b3c4d5e-6f70-4182-93a4-b5c6d7e8f901';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';

/** A lab result: one number, with its normal range. */
export const labCreateExample: FhirObservation = {
  resourceType: 'Observation',
  status: 'final',
  category: [{ coding: [{ system: CATEGORY, code: 'laboratory' }] }],
  code: {
    coding: [{ system: LOINC, code: '1558-6' }],
    text: 'Fasting blood sugar',
  },
  subject: { reference: `Patient/${PATIENT_ID}` },
  performer: [{ reference: `Practitioner/${PRACTITIONER_ID}` }],
  effectiveDateTime: '2027-01-20T03:00:00Z',
  valueQuantity: { value: 108, unit: 'mg/dL' },
  referenceRange: [
    { low: { value: 70, unit: 'mg/dL' }, high: { value: 100, unit: 'mg/dL' } },
  ],
};

/** A vital sign: blood pressure 132/86, one result with two parts. */
export const bloodPressureCreateExample: FhirObservation = {
  resourceType: 'Observation',
  status: 'final',
  category: [{ coding: [{ system: CATEGORY, code: 'vital-signs' }] }],
  code: {
    coding: [{ system: LOINC, code: BLOOD_PRESSURE }],
    text: 'Blood pressure',
  },
  subject: { reference: `Patient/${PATIENT_ID}` },
  performer: [{ reference: `Practitioner/${PRACTITIONER_ID}` }],
  effectiveDateTime: '2027-01-20T04:10:00Z',
  component: [
    {
      code: { coding: [{ system: LOINC, code: SYSTOLIC }], text: 'Systolic' },
      valueQuantity: { value: 132, unit: 'mmHg' },
    },
    {
      code: { coding: [{ system: LOINC, code: DIASTOLIC }], text: 'Diastolic' },
      valueQuantity: { value: 86, unit: 'mmHg' },
    },
  ],
};

/** What the server returns. */
export const observationExample: FhirObservation = {
  ...labCreateExample,
  id: EXAMPLE_ID,
  meta: { versionId: '1', lastUpdated: '2027-01-20T04:20:10.000Z' },
};

/** What a doctor sends to correct a typing mistake: it was 180, not 108. */
export const observationCorrectExample: FhirObservation = {
  ...observationExample,
  valueQuantity: { value: 180, unit: 'mg/dL' },
};

export const observationBundleExample: Bundle<FhirObservation> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/Observation?code=1558-6&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/Observation/${EXAMPLE_ID}`,
      resource: observationExample,
      search: { mode: 'match' },
    },
  ],
};

export const badRequestExample = outcomeExample(
  'invalid',
  'component: a blood pressure needs one systolic (8480-6) and one diastolic (8462-4)',
);

export const conflictExample = outcomeExample(
  'conflict',
  'The result was changed by someone else. Read it again.',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `Observation/${EXAMPLE_ID} not found`,
);
