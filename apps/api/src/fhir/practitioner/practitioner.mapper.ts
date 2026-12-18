import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import type {
  Prisma,
  Practitioner as PractitionerRow,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { type NameColumns, toNameColumns } from '../common/name-columns.js';

/**
 * The columns we write when a Practitioner is created or updated.
 * No `id`, `versionId` or `lastUpdated`: the server owns those.
 */
export interface PractitionerWriteData extends NameColumns {
  resource: Prisma.InputJsonValue;
  active: boolean;
}

/**
 * Database row → FHIR Practitioner (what the API returns).
 * `id` and `meta` come after the stored JSON, so the columns always win.
 */
export function toFhirPractitioner(row: PractitionerRow): FhirPractitioner {
  // Only toPractitionerData writes this column, so we know what's in it.
  const resource = row.resource as unknown as FhirPractitioner;

  return {
    ...resource,
    resourceType: 'Practitioner',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR Practitioner (what the client sent) → columns to write: the body
 * without `id` and `meta`, plus copies of the fields we search on.
 */
export function toPractitionerData(
  practitioner: FhirPractitioner,
): PractitionerWriteData {
  // Copy first: `delete` on the original would change the caller's object.
  const resource = { ...practitioner };
  delete resource.id;
  delete resource.meta;

  return {
    resource: resource as unknown as Prisma.InputJsonValue,
    ...toNameColumns(practitioner.name),
    // `??`, not `||`: an explicit `false` must stay false.
    active: practitioner.active ?? true,
  };
}
