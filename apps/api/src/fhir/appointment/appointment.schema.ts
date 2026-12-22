import { z } from 'zod';
import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import {
  fhirInstant,
  fhirString,
  hasExactlyOne,
} from '../common/datatypes.schema.js';

/**
 * The statuses we use, out of FHIR's ten.
 * https://hl7.org/fhir/R4/valueset-appointmentstatus.html
 */
export const APPOINTMENT_STATUSES = [
  'proposed',
  'booked',
  'fulfilled',
  'cancelled',
  'noshow',
] as const;

/** https://hl7.org/fhir/R4/valueset-participationstatus.html */
const PARTICIPATION_STATUSES = [
  'accepted',
  'declined',
  'tentative',
  'needs-action',
] as const;

const participant = z.looseObject({
  actor: z
    .looseObject({
      reference: fhirString.optional(),
      display: fhirString.optional(),
    })
    .optional(),
  status: z.enum(PARTICIPATION_STATUSES),
});

/** The people (and rooms) in a participant list, as "Type/id". */
const actorsOf = (list: z.infer<typeof participant>[]) =>
  list.map((p) => p.actor?.reference);

/**
 * The body of POST /fhir/Appointment, checked before the controller runs.
 * Same approach as patientSchema: check what we support, keep the rest
 * (looseObject). https://hl7.org/fhir/R4/appointment.html
 *
 * Only the SHAPE is checked here. Rules that depend on who is asking, the
 * clock or the database are in AppointmentService.
 */
export const appointmentSchema = z
  .looseObject({
    resourceType: z.literal('Appointment', {
      error: 'must be "Appointment"',
    }),
    id: z.string().optional(),
    meta: z.looseObject({}).optional(),
    status: z.enum(APPOINTMENT_STATUSES),
    description: fhirString.optional(),
    // Optional in FHIR (a proposal may have no time yet), required here.
    start: fhirInstant,
    end: fhirInstant,
    // Other participants (a room, a relative) are allowed and kept.
    participant: z
      .array(participant)
      .refine((list) => hasExactlyOne('Patient', actorsOf(list)), {
        error: 'needs exactly one Patient/<UUID>',
      })
      .refine((list) => hasExactlyOne('Practitioner', actorsOf(list)), {
        error: 'needs exactly one Practitioner/<UUID>',
      }),
  })
  // Compares two fields, so it's on the object. Dates, not strings: the zones
  // may differ. Written as "not (end <= start)" because Zod also runs this
  // when a date is invalid: every comparison with an Invalid Date is false,
  // so "tomorrow" gives one message, not two.
  .refine((a) => !(new Date(a.end) <= new Date(a.start)), {
    error: 'must be after start',
    path: ['end'],
  });

/** What the schema lets through. */
export type AppointmentInput = z.infer<typeof appointmentSchema>;

/** Compile-time check that AppointmentInput is valid FHIR (see patientSchema). */
type AssertTrue<T extends true> = T;
export type AppointmentInputIsFhir = AssertTrue<
  AppointmentInput extends FhirAppointment ? true : false
>;
