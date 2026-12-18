import {
  type AndOr,
  type SearchQuery,
  type StringMatch,
  parseBooleanParam,
  parseIdParam,
  parsePaging,
  parseStringParam,
  readSearchParams,
} from '../common/search-params.js';

/**
 * A parsed, checked Practitioner search. Same idea as PatientSearch: every
 * field is AND-of-ORs, and an empty array means "no filter".
 */
export interface PractitionerSearch {
  ids: AndOr<string>;
  /** `name`: matches family OR given. */
  names: AndOr<StringMatch>;
  actives: AndOr<boolean>;
  count: number;
  offset: number;
  /** The parameters we used, for the Bundle's `self` link. */
  applied: [string, string][];
}

/**
 * `GET /fhir/Practitioner?...` query → PractitionerSearch.
 * Supported: _id, name, active, _count, _offset.
 * Unknown parameters are ignored; a bad value for a known one → 400.
 */
export function parsePractitionerSearch(
  query: SearchQuery,
): PractitionerSearch {
  const params = readSearchParams(query);
  const search: PractitionerSearch = {
    ids: [],
    names: [],
    actives: [],
    ...parsePaging(params),
    applied: [],
  };

  for (const param of params) {
    switch (param.name) {
      case '_id':
        search.ids.push(...parseIdParam(param));
        break;
      case 'name':
        search.names.push(...parseStringParam(param));
        break;
      case 'active':
        search.actives.push(...parseBooleanParam(param));
        break;
      default:
        continue;
    }
    for (const value of param.values) {
      search.applied.push([param.key, value]);
    }
  }

  return search;
}
