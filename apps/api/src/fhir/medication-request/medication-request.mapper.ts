import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type {
  MedicationRequest as MedicationRequestRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { parseReference } from '../common/reference.js';

/**
 * The columns we write when a MedicationRequest is created or updated.
 * No `id`, `versionId` or `lastUpdated`: the server owns those.
 */
export interface MedicationRequestWriteData {
  resource: Prisma.InputJsonValue;
  status: string;
  authoredOn: Date;
  patientId: string;
  requesterId: string;
  // `null`, never `undefined`: undefined would keep the old value in an update.
  encounterId: string | null;
}

/**
 * Database row → FHIR MedicationRequest (what the API returns).
 * `id` and `meta` come after the stored JSON, so the columns always win.
 */
export function toFhirMedicationRequest(
  row: MedicationRequestRow,
): FhirMedicationRequest {
  // Only toMedicationRequestData writes this column, so we know what's in it.
  const resource = row.resource as unknown as FhirMedicationRequest;

  return {
    ...resource,
    resourceType: 'MedicationRequest',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR MedicationRequest (already checked by medicationRequestSchema) →
 * columns to write: the body without `id` and `meta`, plus the search fields.
 */
export function toMedicationRequestData(
  request: FhirMedicationRequest,
): MedicationRequestWriteData {
  // Copy first: `delete` on the original would change the caller's object.
  const resource = { ...request };
  delete resource.id;
  delete resource.meta;

  const { status, authoredOn, subject, requester, encounter } = request;
  const patientId = parseReference(subject?.reference ?? '', 'Patient')?.id;
  const requesterId = parseReference(
    requester?.reference ?? '',
    'Practitioner',
  )?.id;
  if (!status || !authoredOn || !patientId || !requesterId) {
    // The schema guarantees all four, so this is a bug in our code.
    throw new Error(
      'MedicationRequest without a status, authoredOn, patient or requester',
    );
  }

  return {
    resource: resource as unknown as Prisma.InputJsonValue,
    status,
    authoredOn: new Date(authoredOn),
    patientId,
    requesterId,
    encounterId:
      parseReference(encounter?.reference ?? '', 'Encounter')?.id ?? null,
  };
}
