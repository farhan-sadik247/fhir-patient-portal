import { BadRequestException } from '@nestjs/common';
import {
  type AndOr,
  type DateBound,
  type SearchQuery,
  type StringMatch,
  parseDateParam,
  parsePaging,
  parseStringParam,
  parseTokenParam,
  readSearchParams,
} from '../common/search-params.js';

/** Codes from https://hl7.org/fhir/R4/valueset-administrative-gender.html */
export const GENDERS = ['male', 'female', 'other', 'unknown'] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A parsed, checked Patient search. Every field is AND-of-ORs (see AndOr);
 * an empty array means "no filter on this field".
 * Turned into a Prisma query in the next step.
 */
export interface PatientSearch {
  ids: AndOr<string>;
  /** `name`: matches family OR given. */
  names: AndOr<StringMatch>;
  families: AndOr<StringMatch>;
  givens: AndOr<StringMatch>;
  birthdates: AndOr<DateBound>;
  genders: AndOr<string>;
  count: number;
  offset: number;
  /**
   * The parameters we actually used, as [key, value] pairs, in the order
   * sent. For the Bundle's `self` link: it must show what was applied, so
   * ignored (unknown) parameters are left out. Paging is not included; the
   * link builder adds `_count` and `_offset` itself.
   */
  applied: [string, string][];
}

/**
 * `GET /fhir/Patient?...` query → PatientSearch.
 * Supported: _id, name, family, given, birthdate, gender, _count, _offset.
 *
 * - Unknown parameters are ignored (FHIR's default "lenient" handling) and
 *   left out of `applied`. https://hl7.org/fhir/R4/search.html#errors
 * - A known parameter with a bad value or unsupported modifier → 400.
 */
export function parsePatientSearch(query: SearchQuery): PatientSearch {
  const params = readSearchParams(query);
  const search: PatientSearch = {
    ids: [],
    names: [],
    families: [],
    givens: [],
    birthdates: [],
    genders: [],
    ...parsePaging(params),
    applied: [],
  };

  for (const param of params) {
    switch (param.name) {
      case '_id':
        search.ids.push(...parseIdParam(parseTokenParam(param)));
        break;
      case 'name':
        search.names.push(...parseStringParam(param));
        break;
      case 'family':
        search.families.push(...parseStringParam(param));
        break;
      case 'given':
        search.givens.push(...parseStringParam(param));
        break;
      case 'birthdate':
        search.birthdates.push(...parseDateParam(param));
        break;
      case 'gender':
        search.genders.push(...parseTokenParam(param, GENDERS));
        break;
      default:
        // _count/_offset are already in `search`; anything else is unknown.
        continue;
    }
    for (const value of param.values) {
      search.applied.push([param.key, value]);
    }
  }

  return search;
}

/**
 * Our ids are UUIDs. A non-UUID would reach Postgres as an error (P2007,
 * Lesson 13), so it's a 400 here, the same as `GET /fhir/Patient/xyz`.
 */
function parseIdParam(ids: AndOr<string>): AndOr<string> {
  for (const id of ids.flat()) {
    if (!UUID.test(id)) {
      throw new BadRequestException(`Invalid _id "${id}": expected a UUID`);
    }
  }
  return ids;
}
