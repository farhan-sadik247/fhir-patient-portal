import { z } from 'zod';
import { fhirDate, fhirString } from '../fhir/common/datatypes.schema.js';
import { GENDERS } from '../fhir/patient/patient-search.js';

/**
 * Bodies of POST /api/auth/register and /api/auth/login, checked by the
 * global StandardSchemaValidationPipe (ADR-012) via @Body({ schema }).
 *
 * Plain `z.object` (not looseObject like the FHIR schemas): these bodies are
 * ours, not FHIR, so unknown keys are simply dropped.
 */

/**
 * Rules for a password someone is choosing now (register, admin endpoint).
 * Length only, no "must contain a digit and a symbol" rules: current advice
 * (NIST SP 800-63B, OWASP) is that length matters most and composition rules
 * just make people pick "Password1!". 12+ because this guards health data.
 * The maximum stops someone sending a 10 MB "password" to burn CPU.
 * Never trimmed: spaces are part of a password.
 */
export const newPassword = z
  .string()
  .min(12, { error: 'must be at least 12 characters' })
  .max(128, { error: 'must be at most 128 characters' });

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email({ error: 'must be an email address' })),
  password: newPassword,
  given: fhirString,
  family: fhirString,
  gender: z.enum(GENDERS),
  // Full date for a person registering themselves (FHIR also allows "1990").
  birthDate: fhirDate.refine((value) => value.length === 10, {
    error: 'must be a full date YYYY-MM-DD',
  }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * Login checks only that both fields are there. No email format check: any
 * wrong input should get the same "Invalid email or password" 401.
 */
export const loginSchema = z.object({
  email: z.string().trim().min(1, { error: 'is required' }),
  password: z.string().min(1, { error: 'is required' }).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;
