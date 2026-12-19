import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import type {
  Appointment as AppointmentRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { buildMeta } from '../common/meta.js';
import { parseReference } from '../common/reference.js';

/**
 * The columns we write when an Appointment is created.
 * No `id`, `versionId` or `lastUpdated`: the server owns those.
 */
export interface AppointmentWriteData {
  resource: Prisma.InputJsonValue;
  status: string;
  start: Date;
  end: Date;
  patientId: string;
  practitionerId: string;
}

/**
 * Database row → FHIR Appointment (what the API returns).
 * `id` and `meta` come after the stored JSON, so the columns always win.
 */
export function toFhirAppointment(row: AppointmentRow): FhirAppointment {
  // Only toAppointmentData writes this column, so we know what's in it.
  const resource = row.resource as unknown as FhirAppointment;

  return {
    ...resource,
    resourceType: 'Appointment',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}

/**
 * FHIR Appointment (already checked by appointmentSchema) → columns to write:
 * the body without `id` and `meta`, plus copies of the fields we search on.
 */
export function toAppointmentData(
  appointment: FhirAppointment,
): AppointmentWriteData {
  const { start, end } = appointment;
  if (!start || !end) {
    throw new Error('Appointment without start or end: was it validated?');
  }

  // Copy first: `delete` on the original would change the caller's object.
  const resource = { ...appointment };
  delete resource.id;
  delete resource.meta;

  return {
    resource: resource as unknown as Prisma.InputJsonValue,
    status: appointment.status,
    // A Date is a moment in time, so "10:00+06:00" is stored as 04:00 UTC.
    start: new Date(start),
    end: new Date(end),
    patientId: participantId(appointment, 'Patient'),
    practitionerId: participantId(appointment, 'Practitioner'),
  };
}

/** `participant[].actor.reference` "Patient/abc" → "abc". */
function participantId(appointment: FhirAppointment, type: string): string {
  for (const { actor } of appointment.participant) {
    const id = parseReference(actor?.reference ?? '', type)?.id;
    if (id) return id;
  }
  // The schema guarantees one, so this is a bug in our code, not bad input.
  throw new Error(`Appointment without a ${type}: was it validated?`);
}
