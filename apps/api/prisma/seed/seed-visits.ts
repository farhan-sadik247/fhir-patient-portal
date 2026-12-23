import type {
  Appointment as FhirAppointment,
  Encounter as FhirEncounter,
} from '@medplum/fhirtypes';
import { DAY_MS, dayInDhaka } from '../../src/common/dhaka-time.js';
import { type TimeRange, slotsOfDay } from '../../src/slots/slots.js';

/**
 * Fake appointments and visits. Days are relative to the day the seed runs,
 * so there are always past and coming ones. Reasons are made up.
 */
export interface SeedVisit {
  doctor: string; // email in PRACTITIONERS
  patient: string; // email in PATIENTS
  /** Days from today: -7 = last week, 2 = the day after tomorrow. */
  day: number;
  /** Which slot of that day: 0 = 09:00, 3 = 10:00, 23 = 16:40 (Dhaka). */
  slot: number;
  /** `walk-in` = a visit without an appointment. */
  kind: 'booked' | 'fulfilled' | 'cancelled' | 'noshow' | 'walk-in';
  reason: string;
}

/** Looks up a database id by email. */
export type IdOf = (email: string) => string;

export const NUSRAT = 'dr.nusrat.karim@portal.test';
export const TANVIR = 'dr.tanvir.ahmed@portal.test';
export const FARZANA = 'dr.farzana.islam@portal.test';
export const RAHIM = 'rahim.hossain@portal.test';
const AYESHA = 'ayesha.rahman@portal.test';
export const KAMAL = 'kamal.hossain@portal.test';
export const MITU = 'mitu.begum@portal.test';
const TANIA = 'tania.sultana@portal.test';
const RAFIQ = 'rafiq.miah@portal.test';

// Some patients (Arif, Joya, ...) have nothing on purpose: no doctor can see
// them, which shows the access rule of Lesson 37.
// prettier-ignore
export const VISITS: SeedVisit[] = [
  { doctor: NUSRAT, patient: RAHIM, day: -30, slot: 3, kind: 'fulfilled', reason: 'High blood pressure' },
  { doctor: NUSRAT, patient: KAMAL, day: -14, slot: 6, kind: 'fulfilled', reason: 'Diabetes check' },
  { doctor: TANVIR, patient: KAMAL, day: -7, slot: 2, kind: 'fulfilled', reason: 'Chest pain when walking' },
  { doctor: NUSRAT, patient: AYESHA, day: -3, slot: 9, kind: 'noshow', reason: 'Headache' },
  { doctor: TANVIR, patient: RAHIM, day: -2, slot: 4, kind: 'cancelled', reason: 'Heart check-up' },
  { doctor: FARZANA, patient: MITU, day: -1, slot: 12, kind: 'walk-in', reason: 'Fever and cough' },
  { doctor: TANVIR, patient: RAFIQ, day: 1, slot: 0, kind: 'booked', reason: 'Irregular heartbeat' },
  { doctor: NUSRAT, patient: RAHIM, day: 2, slot: 3, kind: 'booked', reason: 'Blood pressure follow-up' },
  { doctor: NUSRAT, patient: AYESHA, day: 3, slot: 4, kind: 'booked', reason: 'Headache' },
  { doctor: FARZANA, patient: TANIA, day: 5, slot: 15, kind: 'booked', reason: 'Vaccination advice' },
];

/** Did the patient actually come? Only then is there an Encounter. */
export const tookPlace = ({ kind }: SeedVisit): boolean =>
  kind === 'fulfilled' || kind === 'walk-in';

/** The time of a visit, given the moment the seed runs. */
export function timeOf(visit: SeedVisit, now: Date): TimeRange {
  const day = new Date(now.getTime() + visit.day * DAY_MS);
  return slotsOfDay(dayInDhaka(day))[visit.slot];
}

/** The Appointment, or `undefined` for a walk-in. */
export function seedAppointment(
  visit: SeedVisit,
  now: Date,
  idOf: IdOf,
): FhirAppointment | undefined {
  if (visit.kind === 'walk-in') {
    return undefined;
  }
  const { start, end } = timeOf(visit, now);
  return {
    resourceType: 'Appointment',
    status: visit.kind,
    description: visit.reason,
    start: start.toISOString(),
    end: end.toISOString(),
    participant: [
      {
        actor: { reference: `Patient/${idOf(visit.patient)}` },
        status: 'accepted',
      },
      {
        actor: { reference: `Practitioner/${idOf(visit.doctor)}` },
        status: 'accepted',
      },
    ],
  };
}

/** The finished Encounter of a visit that took place. */
export function seedEncounter(
  visit: SeedVisit,
  now: Date,
  idOf: IdOf,
  appointmentId?: string,
): FhirEncounter {
  const { start, end } = timeOf(visit, now);
  return {
    resourceType: 'Encounter',
    status: 'finished',
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: 'AMB',
      display: 'ambulatory',
    },
    subject: { reference: `Patient/${idOf(visit.patient)}` },
    participant: [
      { individual: { reference: `Practitioner/${idOf(visit.doctor)}` } },
    ],
    ...(appointmentId && {
      appointment: [{ reference: `Appointment/${appointmentId}` }],
    }),
    period: { start: start.toISOString(), end: end.toISOString() },
    reasonCode: [{ text: visit.reason }],
  };
}
