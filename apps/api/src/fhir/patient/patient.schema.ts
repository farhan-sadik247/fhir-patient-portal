import { z } from 'zod';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import { parsePartialDate } from '../common/search-params.js';
import { GENDERS } from './patient-search.js';

/**
 * The body of POST and PUT /fhir/Patient, checked before the controller runs.
 * Used as `@Body({ schema: patientSchema })`; the global
 * StandardSchemaValidationPipe (app.module.ts) runs it and turns every
 * problem into one message of a 400 → one OperationOutcome issue.
 * https://docs.nestjs.com/pipes#schema-based-validation
 *
 * Rules (docs/FHIR_GUIDE.md, "Patient"): we check the fields we support and
 * require; everything else FHIR allows (address, extension...) is kept as is.
 * That's why every object is `z.looseObject`: a plain `z.object` would
 * silently drop unknown keys, and we'd lose data the client sent.
 * Full FHIR validation is out of scope (ADR-003).
 */

/** https://hl7.org/fhir/R4/valueset-name-use.html */
const NAME_USES = [
  'usual',
  'official',
  'temp',
  'nickname',
  'anonymous',
  'old',
  'maiden',
] as const;

/** https://hl7.org/fhir/R4/valueset-contact-point-system.html */
const CONTACT_SYSTEMS = [
  'phone',
  'fax',
  'email',
  'pager',
  'url',
  'sms',
  'other',
] as const;

/** https://hl7.org/fhir/R4/valueset-contact-point-use.html */
const CONTACT_USES = ['home', 'work', 'temp', 'old', 'mobile'] as const;

/** FHIR strings must not be empty. https://hl7.org/fhir/R4/datatypes.html#string */
export const fhirString = z
  .string()
  .trim()
  .min(1, { error: 'must not be empty' });

/**
 * FHIR `date`: YYYY, YYYY-MM or YYYY-MM-DD, and a real date (no Feb 30).
 * https://hl7.org/fhir/R4/datatypes.html#date
 * parsePartialDate is the same check the birthdate search uses (Lesson 15).
 */
export const fhirDate = z
  .string()
  .refine((value) => !!parsePartialDate(value), {
    error: 'must be a real date as YYYY, YYYY-MM or YYYY-MM-DD',
  });

/** https://hl7.org/fhir/R4/datatypes.html#HumanName */
const humanName = z
  .looseObject({
    use: z.enum(NAME_USES).optional(),
    family: fhirString.optional(),
    given: z.array(fhirString).optional(),
  })
  .refine((name) => name.family || (name.given?.length ?? 0) > 0, {
    error: 'needs a family or a given name',
  });

/** https://hl7.org/fhir/R4/datatypes.html#ContactPoint */
const contactPoint = z.looseObject({
  system: z.enum(CONTACT_SYSTEMS).optional(),
  value: fhirString.optional(),
  use: z.enum(CONTACT_USES).optional(),
});

export const patientSchema = z.looseObject({
  resourceType: z.literal('Patient', {
    error: 'must be "Patient"',
  }),
  // Kept for PUT (the controller checks it matches the URL). On create, the
  // service ignores id and meta: the server assigns them.
  id: z.string().optional(),
  meta: z.looseObject({}).optional(),
  active: z.boolean().optional(),
  name: z.array(humanName).min(1, { error: 'needs at least one name' }),
  telecom: z.array(contactPoint).optional(),
  gender: z.enum(GENDERS),
  birthDate: fhirDate,
});

/** What the schema lets through. */
export type PatientInput = z.infer<typeof patientSchema>;

/**
 * Compile-time check that PatientInput is a valid FhirPatient. If the schema
 * and fhirtypes ever disagree (say, a gender code FHIR doesn't have),
 * `false` doesn't satisfy `extends true` and this line stops compiling.
 * Types only: nothing here exists at runtime.
 */
type AssertTrue<T extends true> = T;
export type PatientInputIsFhir = AssertTrue<
  PatientInput extends FhirPatient ? true : false
>;
