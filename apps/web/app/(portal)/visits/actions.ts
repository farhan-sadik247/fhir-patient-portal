'use server';

import type { Appointment, Encounter } from '@medplum/fhirtypes';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import { dayOf, today } from '@/lib/dates';
import { idIn, patientIdOf } from '@/lib/fhir';
import {
  type Result,
  type VisitContext,
  newVisit,
  readPrescription,
  readResult,
} from '@/lib/records';
import { requireRole } from '@/lib/user';

/** What an action returns: the errors, or nothing if it worked. */
type Errors = string[] | undefined;

/** The patient is here: opens a visit for this appointment. */
export async function startVisit(appointmentId: string): Promise<Errors> {
  const doctorId = await requireDoctorId();
  let visit: Encounter;
  try {
    const appointment = await api<Appointment>(
      pathTo('Appointment', appointmentId),
    );
    const patientId = patientIdOf(appointment);
    if (
      !patientId ||
      appointment.status !== 'booked' ||
      dayOf(appointment.start ?? '') > today()
    ) {
      return ['This visit can not be started. Please reload the page.'];
    }
    visit = await send<Encounter>(
      'POST',
      '/fhir/Encounter',
      newVisit(patientId, doctorId, {
        id: appointmentId,
        reason: appointment.description,
      }),
    );
  } catch (error) {
    return messagesOf(error);
  }
  // Not inside the try: redirect() throws.
  redirect(`/visits/${visit.id}`);
}

/** A patient who comes without an appointment. */
export async function startWalkIn(patientId: string): Promise<Errors> {
  const doctorId = await requireDoctorId();
  let visit: Encounter;
  try {
    visit = await send<Encounter>(
      'POST',
      '/fhir/Encounter',
      newVisit(patientId, doctorId),
    );
  } catch (error) {
    return messagesOf(error);
  }
  redirect(`/visits/${visit.id}`);
}

export async function markMissed(appointmentId: string): Promise<Errors> {
  await requireDoctorId();
  const path = pathTo('Appointment', appointmentId);
  try {
    const appointment = await api<Appointment>(path);
    // The page may be old: the patient could have cancelled since.
    if (appointment.status !== 'booked') {
      return ['This appointment has changed. Please reload the page.'];
    }
    await send('PUT', path, { ...appointment, status: 'noshow' });
  } catch (error) {
    return messagesOf(error);
  }
  revalidatePath('/schedule');
}

/** The API sets the appointment to "fulfilled" at the same time. */
export async function finishVisit(visitId: string): Promise<Errors> {
  await requireDoctorId();
  const path = pathTo('Encounter', visitId);
  try {
    const visit = await api<Encounter>(path);
    if (visit.status !== 'in-progress') {
      return ['This visit is not open any more. Please reload the page.'];
    }
    await send('PUT', path, {
      ...visit,
      status: 'finished',
      period: { ...visit.period, end: new Date().toISOString() },
    });
  } catch (error) {
    return messagesOf(error);
  }
  revalidatePath(`/visits/${visitId}`);
}

export async function addPrescription(
  visitId: string,
  form: FormData,
): Promise<Errors> {
  return addRecord(visitId, (visit) => readPrescription(form, visit));
}

export async function addResult(
  visitId: string,
  form: FormData,
): Promise<Errors> {
  return addRecord(visitId, (visit) => readResult(form, visit));
}

/** `read` makes the resource out of the form, for this visit. */
async function addRecord(
  visitId: string,
  read: (
    visit: VisitContext,
  ) => Result<{ resourceType: 'MedicationRequest' | 'Observation' }>,
): Promise<Errors> {
  const practitionerId = await requireDoctorId();
  try {
    // Who the patient is comes from the visit, never from the form.
    const visit = await api<Encounter>(pathTo('Encounter', visitId));
    const patientId = idIn(visit.subject?.reference, 'Patient');
    if (visit.status !== 'in-progress' || !patientId) {
      return ['This visit is not open any more. Please reload the page.'];
    }
    const result = read({ visitId, patientId, practitionerId });
    if ('errors' in result) {
      return result.errors;
    }
    const { resource } = result;
    await send('POST', `/fhir/${resource.resourceType}`, resource);
  } catch (error) {
    return messagesOf(error);
  }
  revalidatePath(`/visits/${visitId}`);
}

async function requireDoctorId(): Promise<string> {
  const { practitionerId } = await requireRole('practitioner');
  if (!practitionerId) {
    throw new Error('This account is not linked to a practitioner');
  }
  return practitionerId;
}

/** Arguments of an action come from the browser: they can be anything. */
function pathTo(type: string, id: string): string {
  return `/fhir/${type}/${encodeURIComponent(id)}`;
}

function send<T>(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
): Promise<T> {
  return api<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Only the API's own errors. Others, like a redirect, are thrown again. */
function messagesOf(error: unknown): string[] {
  if (error instanceof ApiError) return error.messages;
  throw error;
}
