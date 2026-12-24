import type { Address, HumanName, Patient } from '@medplum/fhirtypes';

/** The part of a Patient that the profile form can change. Empty: not known. */
export interface Profile {
  given: string;
  family: string;
  birthDate: string;
  gender: string;
  phone: string;
  address: string;
}

export const GENDERS = ['female', 'male', 'other', 'unknown'] as const;

/** FHIR → form. */
export function toProfile(patient: Patient): Profile {
  const name = patient.name?.[nameIndex(patient)];
  return {
    given: name?.given?.join(' ') ?? '',
    family: name?.family ?? '',
    birthDate: patient.birthDate ?? '',
    gender: patient.gender ?? '',
    phone: patient.telecom?.find(isPhone)?.value ?? '',
    address: addressText(patient.address?.[0]),
  };
}

/**
 * Form → FHIR: the same patient with only these fields changed. A PUT replaces
 * the whole resource, so what is not in the form (an email, a second name...)
 * has to be sent back as it was.
 */
export function withProfile(patient: Patient, profile: Profile): Patient {
  const before = toProfile(patient);
  const changed = (field: keyof Profile) => profile[field] !== before[field];
  const updated: Patient = {
    ...patient,
    birthDate: profile.birthDate,
    gender: GENDERS.find((gender) => gender === profile.gender),
  };

  if (changed('given') || changed('family')) {
    const names = patient.name ?? [];
    const index = nameIndex(patient);
    const name: HumanName = {
      ...(names[index] ?? { use: 'official' }),
      family: profile.family,
      ...(changed('given') && { given: [profile.given] }),
    };
    // The full name as one text would still be the old one.
    delete name.text;
    updated.name = names.length ? names.with(index, name) : [name];
  }

  if (changed('phone')) {
    const contacts = patient.telecom ?? [];
    const index = contacts.findIndex(isPhone);
    const others = contacts.filter((_, i) => i !== index);
    updated.telecom = profile.phone
      ? [
          ...others,
          {
            use: 'mobile',
            ...contacts[index],
            system: 'phone',
            value: profile.phone,
          },
        ]
      : others;
  }

  if (changed('address')) {
    const others = patient.address?.slice(1) ?? [];
    updated.address = profile.address
      ? [{ use: 'home', text: profile.address }, ...others]
      : others;
  }

  // FHIR has no empty lists: leave the field out.
  if (updated.telecom?.length === 0) delete updated.telecom;
  if (updated.address?.length === 0) delete updated.address;
  return updated;
}

/** The official name, or else the first one. */
function nameIndex({ name = [] }: Patient): number {
  return Math.max(
    0,
    name.findIndex(({ use }) => use === 'official'),
  );
}

function isPhone({ system }: { system?: string }): boolean {
  return system === 'phone';
}

/** An address is one text, or parts: street lines, city... */
function addressText(address?: Address): string {
  if (!address) return '';
  const { text, line = [], city, postalCode, country } = address;
  return (
    text ?? [...line, city, postalCode, country].filter(Boolean).join(', ')
  );
}
