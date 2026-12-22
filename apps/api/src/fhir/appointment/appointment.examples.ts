import type {
  Appointment as FhirAppointment,
  Bundle,
} from '@medplum/fhirtypes';
import { outcomeExample } from '../common/swagger-examples.js';

/** Example JSON for Swagger. Fake data only. */

const EXAMPLE_ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

/** What a client sends to POST /fhir/Appointment. */
export const appointmentCreateExample: FhirAppointment = {
  resourceType: 'Appointment',
  status: 'booked',
  description: 'Follow-up for blood pressure',
  start: '2027-01-20T04:00:00Z',
  end: '2027-01-20T04:20:00Z',
  participant: [
    { actor: { reference: `Patient/${PATIENT_ID}` }, status: 'accepted' },
    {
      actor: { reference: `Practitioner/${PRACTITIONER_ID}` },
      status: 'accepted',
    },
  ],
};

/** What the server returns. */
export const appointmentExample: FhirAppointment = {
  ...appointmentCreateExample,
  id: EXAMPLE_ID,
  meta: { versionId: '1', lastUpdated: '2026-12-19T09:30:00.000Z' },
};

/** What a patient sends to cancel: what they read, with a new status. */
export const appointmentCancelExample: FhirAppointment = {
  ...appointmentExample,
  status: 'cancelled',
};

export const appointmentBundleExample: Bundle<FhirAppointment> = {
  resourceType: 'Bundle',
  type: 'searchset',
  total: 1,
  link: [
    {
      relation: 'self',
      url: 'http://localhost:3001/fhir/Appointment?status=booked&_count=20&_offset=0',
    },
  ],
  entry: [
    {
      fullUrl: `http://localhost:3001/fhir/Appointment/${EXAMPLE_ID}`,
      resource: appointmentExample,
      search: { mode: 'match' },
    },
  ],
};

export const badRequestExample = outcomeExample(
  'invalid',
  'participant: needs exactly one Patient/<UUID>',
  'start: must be a date and time with a zone, e.g. 2026-12-20T04:00:00Z',
);

export const conflictExample = outcomeExample(
  'conflict',
  'The practitioner already has an appointment at this time',
);

export const notFoundExample = outcomeExample(
  'not-found',
  `Appointment/${EXAMPLE_ID} not found`,
);
