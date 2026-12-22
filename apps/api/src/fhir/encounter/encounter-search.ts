import {
  type AndOr,
  type DateBound,
  type SearchQuery,
  parseDateParam,
  parseIdParam,
  parsePaging,
  parseReferenceParam,
  parseTokenParam,
  readSearchParams,
} from '../common/search-params.js';
import { ENCOUNTER_STATUSES } from './encounter.schema.js';

/**
 * A parsed, checked Encounter search. Same idea as AppointmentSearch: every
 * field is AND-of-ORs, and an empty array means "no filter".
 */
export interface EncounterSearch {
  ids: AndOr<string>;
  patientIds: AndOr<string>;
  practitionerIds: AndOr<string>;
  /** `date`: compared with the start of the visit. Days are UTC days. */
  dates: AndOr<DateBound>;
  statuses: AndOr<string>;
  count: number;
  offset: number;
  /** The parameters we used, for the Bundle's `self` link. */
  applied: [string, string][];
}

/**
 * `GET /fhir/Encounter?...` query → EncounterSearch.
 * Supported: _id, patient, practitioner, date, status, _count, _offset.
 * Unknown parameters are ignored; a bad value for a known one → 400.
 */
export function parseEncounterSearch(query: SearchQuery): EncounterSearch {
  const params = readSearchParams(query);
  const search: EncounterSearch = {
    ids: [],
    patientIds: [],
    practitionerIds: [],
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
      case 'practitioner':
        search.practitionerIds.push(
          ...parseReferenceParam(param, 'Practitioner'),
        );
        break;
      case 'date':
        search.dates.push(...parseDateParam(param));
        break;
      case 'status':
        search.statuses.push(...parseTokenParam(param, ENCOUNTER_STATUSES));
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
