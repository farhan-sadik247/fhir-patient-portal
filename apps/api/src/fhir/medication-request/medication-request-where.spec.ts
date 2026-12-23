import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import { parseMedicationRequestSearch } from './medication-request-search.js';
import {
  buildMedicationRequestWhere,
  prescriptionsVisibleTo,
} from './medication-request-where.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const OTHER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: ID };
const DOCTOR: AuthUser = { ...ADMIN, role: 'practitioner', practitionerId: ID };

describe('prescriptionsVisibleTo', () => {
  it('admin: all; patient: their own', () => {
    expect(prescriptionsVisibleTo(ADMIN)).toEqual({ patient: {} });
    expect(prescriptionsVisibleTo(PATIENT)).toEqual({ patient: { id: ID } });
  });

  it('practitioner: their own, or any of their patients', () => {
    expect(prescriptionsVisibleTo(DOCTOR)).toEqual({
      OR: [{ requesterId: ID }, { patient: patientsVisibleTo(DOCTOR) }],
    });
  });

  it.each<[string, AuthUser]>([
    ['patient', { ...PATIENT, patientId: null }],
    ['practitioner', { ...DOCTOR, practitionerId: null }],
  ])('refuses an unlinked %s', (_label, user) => {
    expect(() => prescriptionsVisibleTo(user)).toThrow(ForbiddenException);
  });
});

describe('MedicationRequest search → where', () => {
  it('turns every parameter into its own AND entry', () => {
    const search = parseMedicationRequestSearch({
      _id: ID,
      patient: `Patient/${ID}`,
      requester: `${ID},Practitioner/${OTHER_ID}`,
      status: 'active,stopped',
      nonsense: 'ignored',
    });

    expect(buildMedicationRequestWhere(search, PATIENT)).toEqual({
      AND: [
        { patient: { id: ID } },
        { id: { in: [ID] } },
        { patientId: { in: [ID] } },
        { requesterId: { in: [ID, OTHER_ID] } },
        { status: { in: ['active', 'stopped'] } },
      ],
    });
    expect(search.applied.map(([key]) => key)).not.toContain('nonsense');
  });

  it.each([
    { requester: `Patient/${ID}` }, // wrong type
    { status: 'finished' }, // an Encounter status
  ])('400 for %j', (query) => {
    expect(() => parseMedicationRequestSearch(query)).toThrow(
      BadRequestException,
    );
  });
});
