import { z } from 'zod';
import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import {
  fhirInstant,
  fhirString,
  hasExactlyOne,
  isReferenceTo,
} from '../common/datatypes.schema.js';

/**
 * The statuses we use, out of FHIR's nine.
 * https://hl7.org/fhir/R4/valueset-encounter-status.html
 */
export const ENCOUNTER_STATUSES = [
  'planned',
  'in-progress',
  'finished',
  'cancelled',
] as const;

/** A required reference to one `type`. */
const referenceTo = (type: string) =>
  z.looseObject({
    reference: z.string().refine((value) => isReferenceTo(type, value), {
      error: `must be ${type}/<UUID>`,
    }),
  });

/**
 * The body of POST and PUT /fhir/Encounter. Same approach as
 * appointmentSchema: check what we support, keep the rest (looseObject).
 * https://hl7.org/fhir/R4/encounter.html
 */
export const encounterSchema = z
  .looseObject({
    resourceType: z.literal('Encounter', { error: 'must be "Encounter"' }),
    id: z.string().optional(),
    meta: z.looseObject({}).optional(),
    status: z.enum(ENCOUNTER_STATUSES),
    // The kind of visit, e.g. AMB (ambulatory). One Coding, required by FHIR.
    class: z.looseObject({
      system: fhirString.optional(),
      code: fhirString,
      display: fhirString.optional(),
    }),
    // The patient. Optional in FHIR, required here.
    subject: referenceTo('Patient'),
    // Others (a nurse, a relative) are allowed and kept.
    participant: z
      .array(
        z.looseObject({
          individual: z
            .looseObject({ reference: fhirString.optional() })
            .optional(),
        }),
      )
      .refine(
        (list) =>
          hasExactlyOne(
            'Practitioner',
            list.map((p) => p.individual?.reference),
          ),
        { error: 'needs exactly one Practitioner/<UUID>' },
      ),
    // A list in FHIR, at most one here. Left out for a walk-in.
    appointment: z
      .array(referenceTo('Appointment'))
      .max(1, { error: 'at most one appointment' })
      .optional(),
    // When the visit really started and ended.
    period: z
      .looseObject({
        start: fhirInstant.optional(),
        end: fhirInstant.optional(),
      })
      // "not (end <= start)": see appointmentSchema.
      .refine(
        (p) => !(p.start && p.end && new Date(p.end) <= new Date(p.start)),
        { error: 'must be after start', path: ['end'] },
      )
      .optional(),
  })
  // What the status claims must be backed by a time.
  .refine(
    (e) =>
      !(e.status === 'in-progress' || e.status === 'finished') ||
      !!e.period?.start,
    {
      error: 'is required when in-progress or finished',
      path: ['period', 'start'],
    },
  )
  .refine((e) => e.status !== 'finished' || !!e.period?.end, {
    error: 'is required when finished',
    path: ['period', 'end'],
  });

/** What the schema lets through. */
export type EncounterInput = z.infer<typeof encounterSchema>;

/** Compile-time check that EncounterInput is valid FHIR (see patientSchema). */
type AssertTrue<T extends true> = T;
export type EncounterInputIsFhir = AssertTrue<
  EncounterInput extends FhirEncounter ? true : false
>;
