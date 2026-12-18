import type { Prisma } from '../../generated/prisma/client.js';
import { anyNameMatch, nameMatch } from '../common/name-where.js';
import type { PatientSearch } from './patient-search.js';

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
