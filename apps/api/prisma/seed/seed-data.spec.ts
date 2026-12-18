import { patientSchema } from '../../src/fhir/patient/patient.schema.js';
import { practitionerSchema } from '../../src/fhir/practitioner/practitioner.schema.js';
import { ADMIN_EMAIL, PATIENTS, PRACTITIONERS } from './seed-data.js';

// The seed writes straight to the database, past the API's validation pipe.
// So these tests check the data against the same schemas.
describe('seed data', () => {
  it.each(PATIENTS)('$email is a valid Patient', ({ resource }) => {
    expect(patientSchema.safeParse(resource).error).toBeUndefined();
  });

  it.each(PRACTITIONERS)('$email is a valid Practitioner', ({ resource }) => {
    expect(practitionerSchema.safeParse(resource).error).toBeUndefined();
  });

  it('has unique, lowercase .test emails', () => {
    const emails = [
      ADMIN_EMAIL,
      ...PRACTITIONERS.map((person) => person.email),
      ...PATIENTS.map((person) => person.email),
    ];

    expect(new Set(emails).size).toBe(emails.length);
    for (const email of emails) {
      expect(email).toMatch(/^[a-z.]+@portal\.test$/);
    }
  });
});
