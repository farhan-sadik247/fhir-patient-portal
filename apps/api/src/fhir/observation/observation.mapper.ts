import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import type {
  Observation as ObservationRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { parseReference } from '../common/reference.js';
import { loincCode } from './loinc.js';

/**
 * The columns we write when an Observation is created or updated.
 * No `id`, `versionId` or `lastUpdated`: the server owns those.
 */
export interface ObservationWriteData {
  resource: Prisma.InputJsonValue;
  status: string;
  category: string;
  effectiveDate: Date;
  patientId: string;
  // `null`, never `undefined`: undefined would keep the old value in an update.
  code: string | null;
  performerId: string | null;
  encounterId: string | null;
}

/**
 * Database row → FHIR Observation (what the API returns).
 * `id` and `meta` come after the stored JSON, so the columns always win.
 */
export function toFhirObservation(row: ObservationRow): FhirObservation {
  // Only toObservationData writes this column, so we know what's in it.
  const resource = row.resource as unknown as FhirObservation;

  return {
    ...resource,
    resourceType: 'Observation',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR Observation (already checked by observationSchema) → columns to
 * write: the body without `id` and `meta`, plus the search fields.
 */
export function toObservationData(
  observation: FhirObservation,
): ObservationWriteData {
  // Copy first: `delete` on the original would change the caller's object.
  const resource = { ...observation };
  delete resource.id;
  delete resource.meta;

  const { status, effectiveDateTime, subject, encounter } = observation;
  const category = observation.category?.[0]?.coding?.[0]?.code;
  const patientId = parseReference(subject?.reference ?? '', 'Patient')?.id;
  if (!status || !category || !effectiveDateTime || !patientId) {
    // The schema guarantees all four, so this is a bug in our code.
    throw new Error(
      'Observation without a status, category, effectiveDateTime or patient',
    );
  }

  // The list may also name a laboratory; we look for the practitioner.
  const performerId = (observation.performer ?? [])
    .map((p) => parseReference(p.reference ?? '', 'Practitioner')?.id)
    .find((id) => id !== undefined);

  return {
    resource: resource as unknown as Prisma.InputJsonValue,
    status,
    category,
    effectiveDate: new Date(effectiveDateTime),
    patientId,
    code: loincCode(observation.code) ?? null,
    performerId: performerId ?? null,
    encounterId:
      parseReference(encounter?.reference ?? '', 'Encounter')?.id ?? null,
  };
}
