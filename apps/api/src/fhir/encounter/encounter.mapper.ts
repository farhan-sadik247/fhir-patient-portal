import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import type {
  Encounter as EncounterRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { parseReference } from '../common/reference.js';

/**
 * The columns we write when an Encounter is created or updated.
 * No `id`, `versionId` or `lastUpdated`: the server owns those.
 */
export interface EncounterWriteData {
  resource: Prisma.InputJsonValue;
  status: string;
  // `null`, never `undefined`: in a Prisma update, undefined means "leave the
  // old value", so a removed field would stay in the column.
  periodStart: Date | null;
  patientId: string;
  practitionerId: string;
  appointmentId: string | null;
}

/**
 * Database row → FHIR Encounter (what the API returns).
 * `id` and `meta` come after the stored JSON, so the columns always win.
 */
export function toFhirEncounter(row: EncounterRow): FhirEncounter {
  // Only toEncounterData writes this column, so we know what's in it.
  const resource = row.resource as unknown as FhirEncounter;

  return {
    ...resource,
    resourceType: 'Encounter',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR Encounter (already checked by encounterSchema) → columns to write:
 * the body without `id` and `meta`, plus copies of the fields we search on.
 */
export function toEncounterData(encounter: FhirEncounter): EncounterWriteData {
  // Copy first: `delete` on the original would change the caller's object.
  const resource = { ...encounter };
  delete resource.id;
  delete resource.meta;

  const { subject, participant = [], appointment = [], period } = encounter;
  const patientId = findId('Patient', [subject?.reference]);
  const practitionerId = findId(
    'Practitioner',
    participant.map((p) => p.individual?.reference),
  );
  if (!patientId || !practitionerId) {
    // The schema guarantees both, so this is a bug in our code, not bad input.
    throw new Error('Encounter without a patient or practitioner');
  }

  return {
    resource: resource as unknown as Prisma.InputJsonValue,
    status: encounter.status,
    periodStart: period?.start ? new Date(period.start) : null,
    patientId,
    practitionerId,
    appointmentId:
      findId(
        'Appointment',
        appointment.map((a) => a.reference),
      ) ?? null,
  };
}

/** The id of the first `type` reference: "Patient/abc" → "abc". */
function findId(
  type: string,
  references: (string | undefined)[],
): string | undefined {
  for (const reference of references) {
    const id = parseReference(reference ?? '', type)?.id;
    if (id) return id;
  }
  return undefined;
}
