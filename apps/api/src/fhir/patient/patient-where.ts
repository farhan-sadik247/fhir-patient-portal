import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { anyNameMatch, nameMatch } from '../common/name-where.js';
import type { PatientSearch } from './patient-search.js';

/**
 * Which patients this user may see, as a Prisma `where`. Read and search must
 * both include it.
 *
 * A practitioner's own patients: an appointment that isn't cancelled, or any
 * recorded visit (which covers walk-ins).
 *
 * Written as "who MAY", like `visibleTo` for appointments. That one can't be
 * used here: a Patient row has no practitionerId, the link is in other tables.
 */
export function patientsVisibleTo(user: AuthUser): Prisma.PatientWhereInput {
  if (user.role === 'admin') {
    return {};
  }
  if (user.role === 'patient' && user.patientId) {
    return { id: user.patientId };
  }
  if (user.role === 'practitioner' && user.practitionerId) {
    const { practitionerId } = user;
    return {
      // `some` = at least one linked row matches (SQL: EXISTS).
      OR: [
        {
          appointments: {
            some: { practitionerId, status: { not: 'cancelled' } },
          },
        },
        { encounters: { some: { practitionerId } } },
      ],
    };
  }
  throw new ForbiddenException(
    'Your account is not linked to a patient or practitioner',
  );
}

/**
 * PatientSearch (Lesson 15) → Prisma `where`. Pure: no database, so every
 * rule is unit-tested in patient-where.spec.ts.
 *
 * The shapes line up: each AND-group becomes one entry in `AND`, and the
 * values inside a group become an `OR`.
 *   gender=male,female&birthdate=ge1990
 *   → { AND: [ { gender: { in: ['male', 'female'] } },
 *              { OR: [ { birthDate: { gte: 1990-01-01 } } ] } ] }
 * No filters → `{ AND: [] }`, which Prisma reads as "everything".
 */
export function buildPatientWhere(
  search: PatientSearch,
): Prisma.PatientWhereInput {
  const and: Prisma.PatientWhereInput[] = [];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const group of search.names) {
    and.push(anyNameMatch(group));
  }
  for (const group of search.families) {
    and.push({ OR: group.map((match) => nameMatch('family', match)) });
  }
  for (const group of search.givens) {
    and.push({ OR: group.map((match) => nameMatch('given', match)) });
  }
  for (const group of search.birthdates) {
    // Each bound is { gte?, lt? }: exactly Prisma's date filter shape.
    and.push({ OR: group.map((bound) => ({ birthDate: bound })) });
  }
  for (const genders of search.genders) {
    and.push({ gender: { in: genders } });
  }

  return { AND: and };
}
