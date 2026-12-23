import {
  type AndOr,
  type SearchQuery,
  parseIdParam,
  parsePaging,
  parseReferenceParam,
  parseTokenParam,
  readSearchParams,
} from '../common/search-params.js';
import { MEDICATION_REQUEST_STATUSES } from './medication-request.schema.js';

/**
 * A parsed, checked MedicationRequest search. Same idea as EncounterSearch:
 * every field is AND-of-ORs, and an empty array means "no filter".
 */
export interface MedicationRequestSearch {
  ids: AndOr<string>;
  patientIds: AndOr<string>;
  requesterIds: AndOr<string>;
  statuses: AndOr<string>;
  count: number;
  offset: number;
  /** The parameters we used, for the Bundle's `self` link. */
  applied: [string, string][];
}

/**
 * `GET /fhir/MedicationRequest?...` query → MedicationRequestSearch.
 * Supported: _id, patient, requester, status, _count, _offset.
 * Unknown parameters are ignored; a bad value for a known one → 400.
 */
export function parseMedicationRequestSearch(
  query: SearchQuery,
): MedicationRequestSearch {
  const params = readSearchParams(query);
  const search: MedicationRequestSearch = {
    ids: [],
    patientIds: [],
    requesterIds: [],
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
      case 'requester':
        search.requesterIds.push(...parseReferenceParam(param, 'Practitioner'));
        break;
      case 'status':
        search.statuses.push(
          ...parseTokenParam(param, MEDICATION_REQUEST_STATUSES),
        );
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
