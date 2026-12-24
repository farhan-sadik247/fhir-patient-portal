'use server';

import type { Appointment } from '@medplum/fhirtypes';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import { requireRole } from '@/lib/user';

export interface BookingState {
  errors?: string[];
  reason?: string;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Books one free slot for the logged-in patient. */
export async function bookAppointment(
  doctorId: string,
  _previous: BookingState,
  form: FormData,
): Promise<BookingState> {
  // Who it is for comes from the session, never from the form.
  const { patientId } = await requireRole('patient');
  const [start, end] = String(form.get('slot') ?? '').split('/');
  const reason = String(form.get('reason') ?? '').trim();

  const appointment: Appointment = {
    resourceType: 'Appointment',
    status: 'booked',
    start,
    end,
    // FHIR has no empty strings: leave it out.
    ...(reason && { description: reason }),
    participant: [
      { actor: { reference: `Patient/${patientId}` }, status: 'accepted' },
      { actor: { reference: `Practitioner/${doctorId}` }, status: 'accepted' },
    ],
  };

  try {
    await api('/fhir/Appointment', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(appointment),
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Show the free times again: the list on the screen is old.
    revalidatePath(`/doctors/${doctorId}`);
    return {
      // 409: someone else was faster.
      errors:
        error.status === 409
          ? ['This time was just taken. Please choose another one.']
          : error.messages,
      reason,
    };
  }
  redirect('/appointments');
}

/** Returns the errors, or nothing if it worked. */
export async function cancelAppointment(
  appointmentId: string,
): Promise<string[] | undefined> {
  const path = `/fhir/Appointment/${encodeURIComponent(appointmentId)}`;
  try {
    // A FHIR update sends the whole resource. So we read it now, and change
    // only the status: the API refuses any other change from a patient.
    const appointment = await api<Appointment>(path);
    await api(path, {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({ ...appointment, status: 'cancelled' }),
    });
  } catch (error) {
    if (error instanceof ApiError) return error.messages;
    throw error;
  }
  revalidatePath('/appointments');
}
