import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { parseAppointmentSearch } from './appointment-search.js';
import { buildAppointmentWhere, visibleTo } from './appointment-where.js';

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

describe('Appointment search → where', () => {
  it('turns every parameter into its own AND entry', () => {
    const search = parseAppointmentSearch({
      _id: ID,
      patient: `Patient/${ID}`,
      practitioner: `${ID},Practitioner/${OTHER_ID}`,
      date: ['ge2035-03-05', 'lt2035-03-07'],
      status: 'booked,fulfilled',
      nonsense: 'ignored',
    });

    expect(buildAppointmentWhere(search, ADMIN)).toEqual({
      AND: [
        {},
        { id: { in: [ID] } },
        { patientId: { in: [ID] } },
        { practitionerId: { in: [ID, OTHER_ID] } },
        { OR: [{ start: { gte: new Date('2035-03-05') } }] },
        { OR: [{ start: { lt: new Date('2035-03-07') } }] },
        { status: { in: ['booked', 'fulfilled'] } },
      ],
    });
    expect(search.applied.map(([key]) => key)).not.toContain('nonsense');
  });

  it("asking for someone else's appointments keeps the own-only rule", () => {
    const search = parseAppointmentSearch({ patient: OTHER_ID });

    expect(buildAppointmentWhere(search, PATIENT)).toEqual({
      AND: [{ patientId: ID }, { patientId: { in: [OTHER_ID] } }],
    });
  });

  it.each([
    { patient: 'xyz' },
    { patient: `Practitioner/${ID}` }, // wrong type
    { practitioner: `Patient/${ID}` },
    { 'patient:missing': 'true' },
    { date: '2035-03-05T04:00:00Z' }, // times are not supported
    { status: 'arrived' },
  ])('400 for %j', (query) => {
    expect(() => parseAppointmentSearch(query)).toThrow(BadRequestException);
  });
});
