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

/** The id in "Practitioner/<id>" among the participants. */
export function doctorIdOf(appointment: Appointment): string | undefined {
  return appointment.participant
    .map(({ actor }) => actor?.reference)
    .find((reference) => reference?.startsWith('Practitioner/'))
    ?.split('/')[1];
}

/**
 * The names of the doctors in these appointments, by id. An appointment has
 * only the doctor's id. One request for all, not one for each appointment.
 */
export async function doctorNamesOf(
  appointments: Appointment[],
): Promise<Map<string, string>> {
  const ids = new Set(appointments.flatMap((a) => doctorIdOf(a) ?? []));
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
