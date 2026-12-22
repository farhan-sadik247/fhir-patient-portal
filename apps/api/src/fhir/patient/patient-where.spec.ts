import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { parsePatientSearch } from './patient-search.js';
import { buildPatientWhere, patientsVisibleTo } from './patient-where.js';

/** Parse a query and build the where: tests read like URLs. */
const whereFor = (query: Record<string, unknown>) =>
  buildPatientWhere(parsePatientSearch(query));

const insensitive = 'insensitive' as const;

describe('patientsVisibleTo', () => {
  const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  const ADMIN: AuthUser = {
    userId: 'u1',
    role: 'admin',
    patientId: null,
    practitionerId: null,
  };
  const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: ID };
  const DOCTOR: AuthUser = {
    ...ADMIN,
    role: 'practitioner',
    practitionerId: ID,
  };

  it('admin: everyone; patient: themself; practitioner: linked patients', () => {
    expect(patientsVisibleTo(ADMIN)).toEqual({});
    expect(patientsVisibleTo(PATIENT)).toEqual({ id: ID });
    expect(patientsVisibleTo(DOCTOR)).toEqual({
      OR: [
        {
          appointments: {
            some: { practitionerId: ID, status: { not: 'cancelled' } },
          },
        },
        { encounters: { some: { practitionerId: ID } } },
      ],
    });
  });

  it.each<[string, AuthUser]>([
    ['patient', { ...PATIENT, patientId: null }],
    ['practitioner', { ...DOCTOR, practitionerId: null }],
  ])('refuses an unlinked %s instead of showing everyone', (_l, user) => {
    expect(() => patientsVisibleTo(user)).toThrow(ForbiddenException);
  });
});

describe('buildPatientWhere', () => {
  it('no filters → AND: [] (everything)', () => {
    expect(whereFor({})).toEqual({ AND: [] });
  });

  it('family (default) = start of any word, case-insensitive', () => {
    expect(whereFor({ family: 'kh' })).toEqual({
      AND: [
        {
          OR: [
            {
              OR: [
                { family: { startsWith: 'kh', mode: insensitive } },
                { family: { contains: ' kh', mode: insensitive } },
              ],
            },
          ],
        },
      ],
    });
  });

  it('given:contains = anywhere, case-insensitive', () => {
    expect(whereFor({ 'given:contains': 'him' })).toEqual({
      AND: [{ OR: [{ given: { contains: 'him', mode: insensitive } }] }],
    });
  });

  it('family:exact checks the FHIR JSON with JSONB containment', () => {
    expect(whereFor({ 'family:exact': 'Van Der Berg' })).toEqual({
      AND: [
        {
          OR: [
            {
              resource: {
                path: ['name'],
                array_contains: [{ family: 'Van Der Berg' }],
              },
            },
          ],
        },
      ],
    });
  });

  it('given:exact looks for the value inside a given array', () => {
    expect(whereFor({ 'given:exact': 'Rahim' })).toEqual({
      AND: [
        {
          OR: [
            {
              resource: {
                path: ['name'],
                array_contains: [{ given: ['Rahim'] }],
              },
            },
          ],
        },
      ],
    });
  });

  it('name matches family OR given, for each OR value', () => {
    const where = whereFor({ 'name:contains': 'ra,ka' });

    expect(where).toEqual({
      AND: [
        {
          OR: [
            { family: { contains: 'ra', mode: insensitive } },
            { given: { contains: 'ra', mode: insensitive } },
            { family: { contains: 'ka', mode: insensitive } },
            { given: { contains: 'ka', mode: insensitive } },
          ],
        },
      ],
    });
  });

  it('repeated birthdate = AND of two bounds (a range)', () => {
    expect(whereFor({ birthdate: ['ge1990', 'lt2000'] })).toEqual({
      AND: [
        { OR: [{ birthDate: { gte: new Date('1990-01-01T00:00:00Z') } }] },
        { OR: [{ birthDate: { lt: new Date('2000-01-01T00:00:00Z') } }] },
      ],
    });
  });

  it('gender and _id use `in`', () => {
    const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    expect(whereFor({ gender: 'male,female', _id: id })).toEqual({
      AND: [{ id: { in: [id] } }, { gender: { in: ['male', 'female'] } }],
    });
  });

  it('escapes LIKE wildcards in the search text', () => {
    expect(whereFor({ 'family:contains': '50%_off' })).toEqual({
      AND: [
        { OR: [{ family: { contains: '50\\%\\_off', mode: insensitive } }] },
      ],
    });
  });
});
