import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { visibleTo } from './visible-to.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: ID };
const DOCTOR: AuthUser = { ...ADMIN, role: 'practitioner', practitionerId: ID };

describe('visibleTo', () => {
  it('admin: everything; others: only their own', () => {
    expect(visibleTo(ADMIN)).toEqual({});
    expect(visibleTo(PATIENT)).toEqual({ patientId: ID });
    expect(visibleTo(DOCTOR)).toEqual({ practitionerId: ID });
  });

  it.each<[string, AuthUser]>([
    ['patient', { ...PATIENT, patientId: null }],
    ['practitioner', { ...DOCTOR, practitionerId: null }],
    // The link must match the role.
    ['patient with only a practitionerId', { ...DOCTOR, role: 'patient' }],
  ])('refuses an unlinked %s instead of showing everything', (_l, user) => {
    expect(() => visibleTo(user)).toThrow(ForbiddenException);
  });
});
