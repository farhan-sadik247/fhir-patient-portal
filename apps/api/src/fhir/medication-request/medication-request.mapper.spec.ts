import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import {
  toFhirMedicationRequest,
  toMedicationRequestData,
} from './medication-request.mapper.js';

const ID = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER_ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';

const request: FhirMedicationRequest = {
  resourceType: 'MedicationRequest',
  status: 'active',
  intent: 'order',
  medicationCodeableConcept: { text: 'Amlodipine 5 mg tablet' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  requester: { reference: `Practitioner/${DOCTOR_ID}` },
  encounter: { reference: `Encounter/${ENCOUNTER_ID}` },
  authoredOn: '2026-12-23T10:15:00+06:00',
  dosageInstruction: [{ text: '1 tablet once a day' }],
};

describe('toMedicationRequestData', () => {
  it('copies the search fields and ids out, authoredOn as UTC', () => {
    expect(toMedicationRequestData(request)).toEqual({
      resource: request,
      status: 'active',
      authoredOn: new Date('2026-12-23T04:15:00Z'),
      patientId: PATIENT_ID,
      requesterId: DOCTOR_ID,
      encounterId: ENCOUNTER_ID,
    });
  });

  it('uses null, not undefined, when there is no encounter', () => {
    const data = toMedicationRequestData({ ...request, encounter: undefined });
    expect(data.encounterId).toBeNull();
  });

  it("drops the client's id and meta without changing the input", () => {
    const input = { ...request, id: 'mine', meta: { versionId: '99' } };
    expect(toMedicationRequestData(input).resource).toEqual(request);
    expect(input.id).toBe('mine');
  });

  it.each([
    { subject: undefined },
    { requester: undefined },
    { authoredOn: undefined },
  ])('throws for a request the schema would refuse: %o', (change) => {
    expect(() =>
      toMedicationRequestData({ ...request, ...change } as never),
    ).toThrow('MedicationRequest without');
  });
});

it('toFhirMedicationRequest adds id and meta from the columns', () => {
  const lastUpdated = new Date('2026-12-23T10:00:00Z');
  const row = {
    ...toMedicationRequestData(request),
    resource: { ...request, id: 'old' } as never,
    id: ID,
    versionId: 3,
    lastUpdated,
  };
  expect(toFhirMedicationRequest(row)).toEqual({
    ...request,
    id: ID,
    meta: { versionId: '3', lastUpdated: lastUpdated.toISOString() },
  });
});
