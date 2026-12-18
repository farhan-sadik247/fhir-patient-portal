import type { StringMatch } from './search-params.js';

/**
 * Searching by name, shared by every resource whose table has `family`,
 * `given` and `resource` columns (Patient, Practitioner).
 */

interface TextFilter {
  startsWith?: string;
  contains?: string;
  mode: 'insensitive';
}

/**
 * The part of a Prisma `where` that name searches need. Prisma generates a
 * separate type per table (PatientWhereInput, PractitionerWhereInput); this
 * small shape fits both, so TypeScript accepts it in either.
 */
export interface NameWhere {
  family?: TextFilter;
  given?: TextFilter;
  resource?: { path: string[]; array_contains: object[] };
  OR?: NameWhere[];
}

/** The `name` parameter: family OR given, for each comma-separated value. */
export function anyNameMatch(group: StringMatch[]): NameWhere {
  return {
    OR: group.flatMap((match) => [
      nameMatch('family', match),
      nameMatch('given', match),
    ]),
  };
}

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
export function nameMatch(
  field: 'family' | 'given',
  { mode, value }: StringMatch,
): NameWhere {
  if (mode === 'exact') {
    const entry = field === 'family' ? { family: value } : { given: [value] };
    return { resource: { path: ['name'], array_contains: [entry] } };
  }

  const text = escapeLike(value);
  if (mode === 'contains') {
    return { [field]: { contains: text, mode: 'insensitive' } };
  }
  return {
    OR: [
      { [field]: { startsWith: text, mode: 'insensitive' } },
      { [field]: { contains: ` ${text}`, mode: 'insensitive' } },
    ],
  };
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
