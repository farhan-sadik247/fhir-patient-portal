import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type {
  Prisma,
  Patient as PatientRow,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { type NameColumns, toNameColumns } from '../common/name-columns.js';

/**
 * The columns we write when a Patient is created or updated.
 * `id`, `versionId` and `lastUpdated` are not here: the database and the
 * service own those, never the client.
 */
export interface PatientWriteData extends NameColumns {
  resource: Prisma.InputJsonValue;
  birthDate: Date | null;
  gender: string | null;
  active: boolean;
}

/**
 * Database row → FHIR Patient (what the API returns).
 *
 * The stored JSON has no `id` or `meta`; they come from the row's own columns.
 * They are spread *after* the JSON, so the columns always win.
 */
export function toFhirPatient(row: PatientRow): FhirPatient {
  // `resource` is typed as Prisma's generic JsonValue. We are the only code
  // that writes this column (via toPatientData), so we know it's a Patient.
  const resource = row.resource as unknown as FhirPatient;

  return {
    ...resource,
    resourceType: 'Patient',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR Patient (what the client sent) → columns to write.
 *
 * - `resource`: the body without `id` and `meta` (server-assigned in FHIR).
 * - search columns: values copied out of the body so search is plain SQL.
 *
 * Only the search columns are read from the body here; the body itself is
 * stored as-is. Checking that it's a valid Patient is the DTO's job (later).
 */
export function toPatientData(patient: FhirPatient): PatientWriteData {
  // Shallow copy, then remove what the client doesn't get to set.
  const resource = { ...patient };
  delete resource.id;
  delete resource.meta;

  return {
    // FHIR types are interfaces without an index signature, so TypeScript
    // won't treat them as Prisma's InputJsonValue even though they are plain
    // JSON. `as unknown as` says "trust me" on purpose (same as toFhirPatient).
    resource: resource as unknown as Prisma.InputJsonValue,
    ...toNameColumns(patient.name),
    birthDate: toDateOrNull(patient.birthDate),
    gender: patient.gender ?? null,
    // Same default as the column: a patient is active unless it says otherwise.
    active: patient.active ?? true,
  };
}

/**
 * FHIR `date` → JS Date for the `@db.Date` column.
 *
 * FHIR allows partial dates: "1990", "1990-05" or "1990-05-20". JavaScript
 * reads all three as UTC midnight at the start of that period, which is what
 * we store. Anything unparseable → null (not searchable by birthdate).
 */
function toDateOrNull(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
