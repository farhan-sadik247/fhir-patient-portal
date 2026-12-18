import { z } from 'zod';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import {
  codeableConcept,
  contactPoint,
  humanName,
} from '../common/datatypes.schema.js';

/**
 * The body of PUT /fhir/Practitioner, checked before the controller runs.
 * Same rules as patientSchema: check what we support, keep everything else
 * (looseObject). https://hl7.org/fhir/R4/practitioner.html
 */
export const practitionerSchema = z.looseObject({
  resourceType: z.literal('Practitioner', {
    error: 'must be "Practitioner"',
  }),
  // The controller checks that `id` matches the URL.
  id: z.string().optional(),
  meta: z.looseObject({}).optional(),
  active: z.boolean().optional(),
  // Optional in FHIR, required here: patients choose a doctor by name.
  name: z.array(humanName).min(1, { error: 'needs at least one name' }),
  telecom: z.array(contactPoint).optional(),
  // Degrees and licences. FHIR requires `code` in each one.
  qualification: z.array(z.looseObject({ code: codeableConcept })).optional(),
});

/** What the schema lets through. */
export type PractitionerInput = z.infer<typeof practitionerSchema>;

/** Compile-time check that PractitionerInput is valid FHIR (see patientSchema). */
type AssertTrue<T extends true> = T;
export type PractitionerInputIsFhir = AssertTrue<
  PractitionerInput extends FhirPractitioner ? true : false
>;
