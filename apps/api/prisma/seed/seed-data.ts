import type {
  Patient as FhirPatient,
  Practitioner as FhirPractitioner,
} from '@medplum/fhirtypes';

/**
 * Fake people for local development. All names are made up. Emails end in
 * `.test`, a domain reserved for testing that can never receive mail
 * (https://datatracker.ietf.org/doc/html/rfc2606#section-2).
 *
 * The email is what makes the seed safe to run twice: if an account with it
 * exists, that person is skipped. So emails must be unique and lowercase.
 */

interface SeedPerson<T> {
  email: string;
  resource: T;
}

export const ADMIN_EMAIL = 'admin@portal.test';

export const PRACTITIONERS: SeedPerson<FhirPractitioner>[] = [
  practitioner('Nusrat', 'Karim', 'MBBS, FCPS (Medicine)'),
  practitioner('Tanvir', 'Ahmed', 'MBBS, MD (Cardiology)'),
  practitioner('Farzana', 'Islam', 'MBBS, DCH (Child Health)'),
];

// Two share a family name and the ages are spread out, so that searches by
// name, gender and birth date have something to find.
export const PATIENTS: SeedPerson<FhirPatient>[] = [
  patient('Rahim', 'Hossain', 'male', '1990-05-20'),
  patient('Ayesha', 'Rahman', 'female', '1992-03-14'),
  patient('Kamal', 'Hossain', 'male', '1958-11-02'),
  patient('Sadia', 'Akter', 'female', '2001-07-30'),
  patient('Imran', 'Chowdhury', 'male', '1985-01-09'),
  patient('Mitu', 'Begum', 'female', '1967-09-25'),
  patient('Arif', 'Mahmud', 'male', '1979-12-17'),
  patient('Tania', 'Sultana', 'female', '1996-04-05'),
  patient('Rafiq', 'Miah', 'male', '1949-08-21'),
  patient('Joya', 'Sarkar', 'other', '1999-02-28'),
];

function practitioner(
  given: string,
  family: string,
  qualification: string,
): SeedPerson<FhirPractitioner> {
  const email = `dr.${given}.${family}@portal.test`.toLowerCase();
  return {
    email,
    resource: {
      resourceType: 'Practitioner',
      active: true,
      name: [{ use: 'official', family, given: [given], prefix: ['Dr.'] }],
      telecom: [{ system: 'email', value: email, use: 'work' }],
      qualification: [{ code: { text: qualification } }],
    },
  };
}

function patient(
  given: string,
  family: string,
  gender: FhirPatient['gender'],
  birthDate: string,
): SeedPerson<FhirPatient> {
  const email = `${given}.${family}@portal.test`.toLowerCase();
  return {
    email,
    resource: {
      resourceType: 'Patient',
      active: true,
      name: [{ use: 'official', family, given: [given] }],
      telecom: [{ system: 'email', value: email, use: 'home' }],
      gender,
      birthDate,
    },
  };
}
