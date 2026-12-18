import { z } from 'zod';
import { newPassword } from '../auth/auth.schema.js';
import { fhirString } from '../fhir/common/datatypes.schema.js';

/**
 * Body of POST /api/admin/practitioners. A short form, not a FHIR resource:
 * the rest of the profile (phone, licences...) can be added later with
 * PUT /fhir/Practitioner/:id.
 */
export const createPractitionerSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email({ error: 'must be an email address' })),
  // Chosen by the admin and passed on to the practitioner. Same rules as for
  // patients who register themselves.
  password: newPassword,
  given: fhirString,
  family: fhirString,
  /** "Dr.", "Prof." */
  prefix: fhirString.optional(),
  /** "MBBS, FCPS (Medicine)" */
  qualification: fhirString.optional(),
});
export type CreatePractitionerInput = z.infer<typeof createPractitionerSchema>;
