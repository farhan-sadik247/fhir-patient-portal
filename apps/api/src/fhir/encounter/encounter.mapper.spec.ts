import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import { toEncounterData, toFhirEncounter } from './encounter.mapper.js';

const ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const APPOINTMENT_ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';

const encounter: FhirEncounter = {
  resourceType: 'Encounter',
  status: 'finished',
  class: { code: 'AMB' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  participant: [
    { individual: { display: 'Nurse Mitu' } },
    { individual: { reference: `Practitioner/${DOCTOR_ID}` } },
  ],
  appointment: [{ reference: `Appointment/${APPOINTMENT_ID}` }],
  period: { start: '2026-12-20T10:00:00+06:00', end: '2026-12-20T04:18:00Z' },
  reasonCode: [{ text: 'Follow-up' }],
};

describe('toEncounterData', () => {
  it('copies the search fields and ids out, the start as UTC', () => {
    expect(toEncounterData(encounter)).toEqual({
      resource: encounter,
      status: 'finished',
      periodStart: new Date('2026-12-20T04:00:00Z'),
      patientId: PATIENT_ID,
      practitionerId: DOCTOR_ID,
      appointmentId: APPOINTMENT_ID,
    });
  });

  it('uses null, not undefined, for a walk-in and for no period', () => {
    const data = toEncounterData({
      ...encounter,
      status: 'planned',
      appointment: undefined,
      period: undefined,
    });
    expect(data.appointmentId).toBeNull();
    expect(data.periodStart).toBeNull();
  });

  it("drops the client's id and meta without changing the input", () => {
    const input = { ...encounter, id: 'mine', meta: { versionId: '99' } };
    expect(toEncounterData(input).resource).toEqual(encounter);
    expect(input.id).toBe('mine');
  });

  it.each([{ subject: undefined }, { participant: [] }])(
    'throws for an encounter the schema would refuse: %o',
    (change) => {
      expect(() => toEncounterData({ ...encounter, ...change })).toThrow(
        'without a patient or practitioner',
      );
    },
  );
});

it('toFhirEncounter adds id and meta from the columns', () => {
  const lastUpdated = new Date('2026-12-22T10:00:00Z');
  const row = {
    ...toEncounterData(encounter),
    resource: { ...encounter, id: 'old' } as never,
    id: ID,
    versionId: 3,
    lastUpdated,
  };
  expect(toFhirEncounter(row)).toEqual({
    ...encounter,
    id: ID,
    meta: { versionId: '3', lastUpdated: lastUpdated.toISOString() },
  });
});
