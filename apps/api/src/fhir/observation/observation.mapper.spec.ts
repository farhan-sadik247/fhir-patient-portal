import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import { toFhirObservation, toObservationData } from './observation.mapper.js';

const ID = '2b3c4d5e-6f70-4182-93a4-b5c6d7e8f901';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER_ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';

const observation: FhirObservation = {
  resourceType: 'Observation',
  status: 'final',
  category: [
    {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/observation-category',
          code: 'laboratory',
        },
      ],
    },
  ],
  code: {
    coding: [
      { system: 'http://city-lab.test/codes', code: 'FBS' },
      { system: 'http://loinc.org', code: '1558-6' },
    ],
  },
  subject: { reference: `Patient/${PATIENT_ID}` },
  performer: [
    { display: 'City Lab' },
    { reference: `Practitioner/${DOCTOR_ID}` },
  ],
  encounter: { reference: `Encounter/${ENCOUNTER_ID}` },
  effectiveDateTime: '2026-12-20T09:00:00+06:00',
  valueQuantity: { value: 108, unit: 'mg/dL' },
};

describe('toObservationData', () => {
  it('copies the search fields and ids out, the LOINC code, the date as UTC', () => {
    expect(toObservationData(observation)).toEqual({
      resource: observation,
      status: 'final',
      category: 'laboratory',
      code: '1558-6',
      effectiveDate: new Date('2026-12-20T03:00:00Z'),
      patientId: PATIENT_ID,
      performerId: DOCTOR_ID,
      encounterId: ENCOUNTER_ID,
    });
  });

  it('uses null, not undefined, for everything optional', () => {
    expect(
      toObservationData({
        ...observation,
        code: { text: 'Local test' },
        performer: undefined,
        encounter: undefined,
      }),
    ).toMatchObject({ code: null, performerId: null, encounterId: null });
  });

  it("drops the client's id and meta without changing the input", () => {
    const input = { ...observation, id: 'mine', meta: { versionId: '99' } };
    expect(toObservationData(input).resource).toEqual(observation);
    expect(input.id).toBe('mine');
  });

  it.each([
    { subject: undefined },
    { category: undefined },
    { effectiveDateTime: undefined },
  ])('throws for an observation the schema would refuse: %o', (change) => {
    expect(() => toObservationData({ ...observation, ...change })).toThrow(
      'Observation without',
    );
  });
});

it('toFhirObservation adds id and meta from the columns', () => {
  const lastUpdated = new Date('2026-12-23T10:00:00Z');
  const row = {
    ...toObservationData(observation),
    resource: { ...observation, id: 'old' } as never,
    id: ID,
    versionId: 3,
    lastUpdated,
    uploadJobId: null,
  };
  expect(toFhirObservation(row)).toEqual({
    ...observation,
    id: ID,
    meta: { versionId: '3', lastUpdated: lastUpdated.toISOString() },
  });
});
