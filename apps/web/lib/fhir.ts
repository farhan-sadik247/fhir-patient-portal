import 'server-only';
import type {
  Appointment,
  Bundle,
  Practitioner,
  Resource,
} from '@medplum/fhirtypes';
import { api } from './api';

/** A FHIR search: a Bundle, unpacked. `total` counts all pages. */
export async function searchFhir<T extends Resource>(
  type: T['resourceType'],
  params: Record<string, string>,
): Promise<{ total: number; resources: T[] }> {
  const query = new URLSearchParams(params);
  const bundle = await api<Bundle<T>>(`/fhir/${type}?${query}`);
  return {
    total: bundle.total ?? 0,
    resources: (bundle.entry ?? []).flatMap(({ resource }) => resource ?? []),
  };
}

/** 'Dr. Nusrat Karim' */
export function doctorName(doctor?: Practitioner): string {
  const name = doctor?.name?.[0];
  return (
    [...(name?.prefix ?? []), ...(name?.given ?? []), name?.family]
      .filter(Boolean)
      .join(' ') || 'Unknown doctor'
  );
}

/** ('Practitioner/123', 'Practitioner') → '123' */
export function idIn(
  reference: string | undefined,
  type: string,
): string | undefined {
  return reference?.startsWith(`${type}/`)
    ? reference.slice(type.length + 1)
    : undefined;
}

/** The doctor among the participants of an appointment. */
export function doctorIdOf(appointment: Appointment): string | undefined {
  return appointment.participant
    .map(({ actor }) => idIn(actor?.reference, 'Practitioner'))
    .find((id) => id !== undefined);
}

/**
 * The names of these doctors, by id. Appointments and prescriptions have only
 * the id. One request for all, not one for each.
 */
export async function doctorNames(
  doctorIds: (string | undefined)[],
): Promise<Map<string, string>> {
  const ids = new Set(doctorIds.filter((id) => id !== undefined));
  if (ids.size === 0) {
    return new Map();
  }
  const { resources } = await searchFhir<Practitioner>('Practitioner', {
    _id: [...ids].join(','), // a comma means "or"
    _count: '100',
  });
  return new Map(
    resources.map((doctor) => [doctor.id ?? '', doctorName(doctor)]),
  );
}
