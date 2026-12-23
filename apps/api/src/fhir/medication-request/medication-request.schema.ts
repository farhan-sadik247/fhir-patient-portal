import { z } from 'zod';
import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import { DAY_MS } from '../../common/dhaka-time.js';
import {
  fhirInstant,
  fhirString,
  referenceTo,
} from '../common/datatypes.schema.js';
import { parsePartialDate } from '../common/search-params.js';

/**
 * The statuses we use, out of FHIR's eight.
 * https://hl7.org/fhir/R4/valueset-medicationrequest-status.html
 */
export const MEDICATION_REQUEST_STATUSES = [
  'active',
  'completed',
  'stopped',
  'cancelled',
] as const;

/** A whole day. FHIR also allows "2026-12", but a reminder needs the day. */
const day = z
  .string()
  .refine((value) => value.length === 10 && !!parsePartialDate(value), {
    error: 'must be a real date as YYYY-MM-DD',
  });

/** The longest prescription: a year, also a leap year. Then it is renewed. */
const MAX_DAYS = 366;
const daysBetween = (start: string, end: string): number =>
  (Date.parse(end) - Date.parse(start)) / DAY_MS;

/** FHIR `time`: no date and no zone. We read it as Dhaka time. */
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/, {
  error: 'must be a time as HH:MM:SS',
});

/**
 * When to take it: `frequency` times every `period` days, at these times,
 * from the first to the last day (both included).
 *
 * strictObject, not looseObject: the reminders are calculated from this. A
 * field we kept but ignored (`dayOfWeek`) would mean reminders on wrong days.
 * https://hl7.org/fhir/R4/datatypes.html#Timing
 */
const repeat = z
  .strictObject({
    frequency: z.int().min(1).max(24),
    period: z.int().min(1),
    periodUnit: z.literal('d', { error: 'must be "d" (days)' }),
    timeOfDay: z
      .array(timeOfDay)
      .refine((times) => new Set(times).size === times.length, {
        error: 'must not repeat a time',
      }),
    boundsPeriod: z
      .looseObject({ start: day, end: day })
      // YYYY-MM-DD sorts like text. The same day is fine: a one-day course.
      .refine((p) => p.end >= p.start, {
        error: 'must not be before start',
        path: ['end'],
      })
      // Every dose becomes a reminder. Without a limit, one prescription until
      // the year 9999 would make millions. Written as "not (too long)", so an
      // invalid day (NaN) gets only its own error.
      .refine((p) => !(daysBetween(p.start, p.end) >= MAX_DAYS), {
        error: `a prescription can last at most ${MAX_DAYS} days`,
        path: ['end'],
      }),
  })
  .refine((r) => r.timeOfDay.length === r.frequency, {
    error: 'needs as many times as frequency',
    path: ['timeOfDay'],
  });

/** How to take the medicine. https://hl7.org/fhir/R4/dosage.html */
const dosage = z.looseObject({
  // Always there: this is what the patient reads.
  text: fhirString,
  // Left out for "when needed": then there are no reminders.
  timing: z.looseObject({ repeat }).optional(),
  doseAndRate: z
    .array(
      z.looseObject({
        doseQuantity: z
          .looseObject({ value: z.number().positive(), unit: fhirString })
          .optional(),
      }),
    )
    .optional(),
});

/**
 * The body of POST and PUT /fhir/MedicationRequest: one medicine.
 * https://hl7.org/fhir/R4/medicationrequest.html
 */
export const medicationRequestSchema = z.looseObject({
  resourceType: z.literal('MedicationRequest', {
    error: 'must be "MedicationRequest"',
  }),
  id: z.string().optional(),
  meta: z.looseObject({}).optional(),
  status: z.enum(MEDICATION_REQUEST_STATUSES),
  // FHIR also has proposals and plans. We only store real prescriptions.
  intent: z.literal('order', { error: 'must be "order"' }),
  // Free text: we have no drug database.
  medicationCodeableConcept: z.looseObject({ text: fhirString }),
  subject: referenceTo('Patient'),
  requester: referenceTo('Practitioner'),
  encounter: referenceTo('Encounter').optional(),
  authoredOn: fhirInstant,
  dosageInstruction: z
    .array(dosage)
    .min(1, { error: 'needs at least one instruction' })
    // Each one can make reminders, so this needs a limit too.
    .max(5, { error: 'at most 5 instructions' }),
});

/** What the schema lets through. */
export type MedicationRequestInput = z.infer<typeof medicationRequestSchema>;

/** Compile-time check that the input is valid FHIR (see patientSchema). */
type AssertTrue<T extends true> = T;
export type MedicationRequestInputIsFhir = AssertTrue<
  MedicationRequestInput extends FhirMedicationRequest ? true : false
>;
