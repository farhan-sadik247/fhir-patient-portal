import { z } from 'zod';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import {
  contactPoint,
  fhirDate,
  humanName,
} from '../common/datatypes.schema.js';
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
