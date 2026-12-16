import type { Prisma } from '../../generated/prisma/client.js';
import type { StringMatch } from '../common/search-params.js';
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
    // `name` matches the family OR the given names.
    and.push({
      OR: group.flatMap((match) => [
        nameMatch('family', match),
        nameMatch('given', match),
      ]),
    });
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

type NameField = 'family' | 'given';

/**
 * One string match on family or given.
 *
 * - start (default): the search column holds all names ("Hossain Khan"), so
 *   "start of any word" = starts with "kh" OR contains " kh". Case-insensitive.
 * - contains: anywhere, case-insensitive.
 * - exact: checked in the FHIR JSON, not the column (the column joins all
 *   names, so "Khan" never equals "Hossain Khan"). JSONB containment: does
 *   `resource.name` hold an entry whose family is exactly "Khan"?
 *   Case-sensitive, one whole name, works for "Van Der Berg".
 */
function nameMatch(
  field: NameField,
  { mode, value }: StringMatch,
): Prisma.PatientWhereInput {
  if (mode === 'exact') {
    const entry = field === 'family' ? { family: value } : { given: [value] };
    return { resource: { path: ['name'], array_contains: [entry] } };
  }

  const text = escapeLike(value);
  if (mode === 'contains') {
    return column(field, { contains: text, mode: 'insensitive' });
  }
  return {
    OR: [
      column(field, { startsWith: text, mode: 'insensitive' }),
      column(field, { contains: ` ${text}`, mode: 'insensitive' }),
    ],
  };
}

/** `{ family: filter }` or `{ given: filter }`, typed (a computed key isn't). */
function column(
  field: NameField,
  filter: Prisma.StringNullableFilter<'Patient'>,
): Prisma.PatientWhereInput {
  return field === 'family' ? { family: filter } : { given: filter };
}

/**
 * Prisma turns `contains`/`startsWith` into SQL `ILIKE '%value%'` and does
 * NOT escape the value (checked against Postgres). In LIKE, `%` = any text
 * and `_` = any one character, so `family:contains=%` would match everyone.
 * A backslash makes them literal (Postgres's default LIKE escape character).
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
