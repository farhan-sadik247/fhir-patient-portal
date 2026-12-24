'use server';

import type { Patient } from '@medplum/fhirtypes';
import { revalidatePath } from 'next/cache';
import { ApiError, api } from '@/lib/api';
import { isDay, today } from '@/lib/dates';
import { GENDERS, type Profile, withProfile } from '@/lib/profile';
import { requireRole } from '@/lib/user';

export interface ProfileState {
  errors?: string[];
  /** What was typed, to show it again after an error. */
  values?: Profile;
  saved?: boolean;
}

export async function saveProfile(
  _previous: ProfileState,
  form: FormData,
): Promise<ProfileState> {
  const { patientId } = await requireRole('patient');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const values: Profile = {
    given: text('given'),
    family: text('family'),
    birthDate: text('birthDate'),
    gender: text('gender'),
    phone: text('phone'),
    address: text('address'),
  };
  const errors = check(values);
  if (errors.length > 0) {
    return { errors, values };
  }

  const path = `/fhir/Patient/${patientId}`;
  try {
    // Read it now, not when the page was opened: the time in which someone
    // else's change could get lost is then very short.
    const patient = await api<Patient>(path);
    await api(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(withProfile(patient, values)),
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { errors: error.messages, values };
  }
  revalidatePath('/profile');
  return { saved: true };
}

/** The API checks too, but its messages are for programmers. */
function check(values: Profile): string[] {
  const { given, family, birthDate, gender, phone, address } = values;
  const errors: string[] = [];
  if (!given || !family) {
    errors.push('Please fill in your first and last name.');
  }
  if (given.length > 100 || family.length > 100) {
    errors.push('A name can have at most 100 characters.');
  }
  if (!isDay(birthDate) || birthDate > today()) {
    errors.push('Please enter a real date of birth, not in the future.');
  }
  if (!GENDERS.some((known) => known === gender)) {
    errors.push('Please choose a gender.');
  }
  if (phone && !/^\+?[\d ()-]{6,20}$/.test(phone)) {
    errors.push('Please enter a phone number such as +880 1700 000000.');
  }
  if (address.length > 200) {
    errors.push('An address can have at most 200 characters.');
  }
  return errors;
}
