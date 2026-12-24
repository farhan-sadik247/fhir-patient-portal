import 'server-only';
import type {
  Appointment,
  Bundle,
  HumanName,
  Patient,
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
  return fullName(doctor?.name?.[0]) || 'Unknown doctor';
}

/** 'Rahim Hossain' */
export function patientName(patient?: Patient): string {
  const names = patient?.name;
  const official = names?.find(({ use }) => use === 'official');
  return fullName(official ?? names?.[0]) || 'Unknown patient';
}

function fullName(name?: HumanName): string {
  return [...(name?.prefix ?? []), ...(name?.given ?? []), name?.family]
    .filter(Boolean)
    .join(' ');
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
  return participantId(appointment, 'Practitioner');
}

/** The patient among the participants of an appointment. */
export function patientIdOf(appointment: Appointment): string | undefined {
  return participantId(appointment, 'Patient');
}

function participantId({ participant }: Appointment, type: string) {
  return participant
    .map(({ actor }) => idIn(actor?.reference, type))
    .find((id) => id !== undefined);
}

/** The names of these doctors, by id. */
export async function doctorNames(ids: (string | undefined)[]) {
  const doctors = await findByIds<Practitioner>('Practitioner', ids);
  return new Map(doctors.map((doctor) => [doctor.id, doctorName(doctor)]));
}

/** The names of these patients, by id. */
export async function patientNames(ids: (string | undefined)[]) {
  const patients = await findByIds<Patient>('Patient', ids);
  return new Map(patients.map((patient) => [patient.id, patientName(patient)]));
}

/**
 * Appointments, visits and prescriptions have only the id of a person. This
 * is one request for all of them, not one for each.
 */
async function findByIds<T extends Patient | Practitioner>(
  type: T['resourceType'],
  ids: (string | undefined)[],
): Promise<T[]> {
  const known = new Set(ids.filter((id) => id !== undefined));
  if (known.size === 0) {
    return [];
  }
  const { resources } = await searchFhir<T>(type, {
    _id: [...known].join(','), // a comma means "or"
    _count: '100',
  });
  return resources;
}
