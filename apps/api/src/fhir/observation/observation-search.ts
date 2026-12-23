import { BadRequestException } from '@nestjs/common';
import {
  type AndOr,
  type DateBound,
  type SearchParam,
  type SearchQuery,
  parseDateParam,
  parseIdParam,
  parsePaging,
  parseReferenceParam,
  parseTokenParam,
  readSearchParams,
} from '../common/search-params.js';
import { LOINC, LOINC_PATTERN } from './loinc.js';
import {
  OBSERVATION_CATEGORIES,
  OBSERVATION_STATUSES,
} from './observation.schema.js';

/**
 * A parsed, checked Observation search. Same idea as EncounterSearch: every
 * field is AND-of-ORs, and an empty array means "no filter".
 */
export interface ObservationSearch {
  ids: AndOr<string>;
  patientIds: AndOr<string>;
  categories: AndOr<string>;
  /** LOINC codes. */
  codes: AndOr<string>;
  /** `date`: when it was measured. Days are UTC days. */
  dates: AndOr<DateBound>;
  statuses: AndOr<string>;
  count: number;
  offset: number;
  /** The parameters we used, for the Bundle's `self` link. */
  applied: [string, string][];
}

/**
 * `GET /fhir/Observation?...` query → ObservationSearch.
 * Supported: _id, patient, category, code, date, status, _count, _offset.
 * Unknown parameters are ignored; a bad value for a known one → 400.
 */
export function parseObservationSearch(query: SearchQuery): ObservationSearch {
  const params = readSearchParams(query);
  const search: ObservationSearch = {
    ids: [],
    patientIds: [],
    categories: [],
    codes: [],
    dates: [],
    statuses: [],
    ...parsePaging(params),
    applied: [],
  };

  for (const param of params) {
    switch (param.name) {
      case '_id':
        search.ids.push(...parseIdParam(param));
        break;
      case 'patient':
        search.patientIds.push(...parseReferenceParam(param, 'Patient'));
        break;
      case 'category':
        search.categories.push(
          ...parseTokenParam(param, OBSERVATION_CATEGORIES),
        );
        break;
      case 'code':
        search.codes.push(...parseLoincParam(param));
        break;
      case 'date':
        search.dates.push(...parseDateParam(param));
        break;
      case 'status':
        search.statuses.push(...parseTokenParam(param, OBSERVATION_STATUSES));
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

/**
 * `code=1558-6` or `code=http://loinc.org|1558-6`, both mean the same. Returns
 * plain codes. https://hl7.org/fhir/R4/search.html#token
 */
function parseLoincParam(param: SearchParam): AndOr<string> {
  const prefix = `${LOINC}|`;
  return parseTokenParam(param).map((group) =>
    group.map((value) => {
      const code = value.startsWith(prefix)
        ? value.slice(prefix.length)
        : value;
      if (!LOINC_PATTERN.test(code)) {
        throw new BadRequestException(
          `Invalid value "${value}" for ${param.name}: expected a LOINC code like 1558-6 or ${prefix}1558-6`,
        );
      }
      return code;
    }),
  );
}
