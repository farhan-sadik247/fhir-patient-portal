import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import { parseObservationSearch } from './observation-search.js';
import {
  buildObservationWhere,
  observationsVisibleTo,
} from './observation-where.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: ID };
const DOCTOR: AuthUser = { ...ADMIN, role: 'practitioner', practitionerId: ID };

describe('observationsVisibleTo', () => {
  it('admin: all; patient: their own', () => {
    expect(observationsVisibleTo(ADMIN)).toEqual({ patient: {} });
    expect(observationsVisibleTo(PATIENT)).toEqual({ patient: { id: ID } });
  });

  it('practitioner: what they recorded, or any of their patients', () => {
    expect(observationsVisibleTo(DOCTOR)).toEqual({
      OR: [{ performerId: ID }, { patient: patientsVisibleTo(DOCTOR) }],
    });
  });

  it.each<[string, AuthUser]>([
    ['patient', { ...PATIENT, patientId: null }],
    ['practitioner', { ...DOCTOR, practitionerId: null }],
  ])('refuses an unlinked %s', (_label, user) => {
    expect(() => observationsVisibleTo(user)).toThrow(ForbiddenException);
  });
});

describe('Observation search → where', () => {
  it('turns every parameter into its own AND entry', () => {
    const search = parseObservationSearch({
      _id: ID,
      patient: `Patient/${ID}`,
      category: 'laboratory',
      code: '1558-6,http://loinc.org|85354-9',
      date: ['ge2026-12-01', 'lt2027'],
      status: 'final,preliminary',
      nonsense: 'ignored',
    });

    expect(buildObservationWhere(search, PATIENT)).toEqual({
      AND: [
        { patient: { id: ID } },
        { id: { in: [ID] } },
        { patientId: { in: [ID] } },
        { category: { in: ['laboratory'] } },
        { code: { in: ['1558-6', '85354-9'] } },
        { OR: [{ effectiveDate: { gte: new Date('2026-12-01') } }] },
        { OR: [{ effectiveDate: { lt: new Date('2027-01-01') } }] },
        { status: { in: ['final', 'preliminary'] } },
      ],
    });
    expect(search.applied.map(([key]) => key)).not.toContain('nonsense');
  });

  it.each([
    { code: 'sugar' },
    { code: 'http://snomed.info/sct|271649006' }, // another code list
    { category: 'imaging' },
    { status: 'active' }, // a MedicationRequest status
  ])('400 for %j', (query) => {
    expect(() => parseObservationSearch(query)).toThrow(BadRequestException);
  });
});
