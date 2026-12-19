import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import type { Appointment as AppointmentRow } from '../../generated/prisma/client.js';
import { toAppointmentData, toFhirAppointment } from './appointment.mapper.js';

const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const stored: FhirAppointment = {
  resourceType: 'Appointment',
  status: 'booked',
  start: '2035-03-05T10:00:00+06:00',
  end: '2035-03-05T10:20:00+06:00',
  participant: [
    // Doctor first: the order must not matter.
    { actor: { reference: `Practitioner/${DOCTOR_ID}` }, status: 'accepted' },
    { actor: { reference: `Patient/${PATIENT_ID}` }, status: 'accepted' },
  ],
};

describe('toAppointmentData', () => {
  it('copies status, times (as UTC) and both ids into columns', () => {
    expect(toAppointmentData(stored)).toEqual({
      resource: stored,
      status: 'booked',
      start: new Date('2035-03-05T04:00:00Z'),
      end: new Date('2035-03-05T04:20:00Z'),
      patientId: PATIENT_ID,
      practitionerId: DOCTOR_ID,
    });
  });

  it("drops the client's id and meta, without changing its object", () => {
    const body = { ...stored, id: 'mine', meta: { versionId: '9' } };

    expect(toAppointmentData(body).resource).toEqual(stored);
    expect(body.id).toBe('mine');
  });

  it.each<[string, Partial<FhirAppointment>]>([
    ['start', { start: undefined }],
    ['Patient', { participant: [stored.participant[0]] }],
    ['Practitioner', { participant: [stored.participant[1]] }],
  ])('throws on a body without %s (unvalidated: our bug)', (_label, change) => {
    expect(() => toAppointmentData({ ...stored, ...change })).toThrow(
      'was it validated?',
    );
  });
});

it('toFhirAppointment adds id and meta from the columns', () => {
  const row: AppointmentRow = {
    ...toAppointmentData(stored),
    resource: stored as unknown as AppointmentRow['resource'],
    id: 'a1',
    versionId: 2,
    lastUpdated: new Date('2026-12-19T10:00:00Z'),
  };

  expect(toFhirAppointment(row)).toEqual({
    ...stored,
    id: 'a1',
    meta: { versionId: '2', lastUpdated: '2026-12-19T10:00:00.000Z' },
  });
});
