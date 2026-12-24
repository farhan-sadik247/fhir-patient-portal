import type {
  Encounter,
  MedicationRequest,
  Observation,
  Quantity,
} from '@medplum/fhirtypes';
import { addDays, isDay, today } from './dates';
import { BLOOD_PRESSURE, PRESSURE_PARTS } from './results';

/**
 * What a doctor records → FHIR. Plain functions: no request, no session.
 * The API checks everything again; the errors here are for people.
 */

/** Who records it, about whom, in which visit. */
export interface VisitContext {
  visitId: string;
  patientId: string;
  practitionerId: string;
}

/** Either the errors or the resource. */
export type Result<T> = { errors: string[] } | { resource: T };

export function newVisit(
  patientId: string,
  practitionerId: string,
  appointment?: { id: string; reason?: string },
): Encounter {
  return {
    resourceType: 'Encounter',
    status: 'in-progress',
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: 'AMB',
      display: 'ambulatory',
    },
    subject: { reference: `Patient/${patientId}` },
    participant: [
      { individual: { reference: `Practitioner/${practitionerId}` } },
    ],
    period: { start: new Date().toISOString() },
    ...(appointment && {
      appointment: [{ reference: `Appointment/${appointment.id}` }],
    }),
    ...(appointment?.reason && { reasonCode: [{ text: appointment.reason }] }),
  };
}

// ── prescriptions ───────────────────────────────────────────────────────────

export const UNITS = ['tablet', 'capsule', 'ml', 'drop', 'puff'];

/** `times` are Dhaka times. The patient gets a reminder at each of them. */
export const HOW_OFTEN = [
  { id: 'once', text: 'once a day', times: ['08:00'] },
  { id: 'twice', text: 'twice a day', times: ['08:00', '20:00'] },
  {
    id: 'three',
    text: 'three times a day',
    times: ['08:00', '14:00', '20:00'],
  },
  { id: 'needed', text: 'when needed', times: [] },
];

const MAX_DAYS = 366;

export function readPrescription(
  form: FormData,
  { visitId, patientId, practitionerId }: VisitContext,
): Result<MedicationRequest> {
  const medicine = textOf(form, 'medicine');
  const amount = numberOf(form, 'amount');
  const unit = UNITS.find((known) => known === textOf(form, 'unit'));
  const often = HOW_OFTEN.find(({ id }) => id === textOf(form, 'often'));
  if (!medicine || medicine.length > 200) {
    return { errors: ['Please enter the medicine (at most 200 characters).'] };
  }
  // NaN > 0 is false, so an empty field is refused too.
  if (!(amount > 0) || !unit) {
    return { errors: ['Please enter how much to take, e.g. 1 tablet.'] };
  }
  if (!often) {
    return { errors: ['Please choose how often to take it.'] };
  }

  const dose = `${amount} ${amount > 1 && unit !== 'ml' ? `${unit}s` : unit}`;
  const request: MedicationRequest = {
    resourceType: 'MedicationRequest',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: { text: medicine },
    subject: { reference: `Patient/${patientId}` },
    requester: { reference: `Practitioner/${practitionerId}` },
    encounter: { reference: `Encounter/${visitId}` },
    authoredOn: new Date().toISOString(),
  };
  const doseAndRate = [{ doseQuantity: { value: amount, unit } }];

  if (often.times.length === 0) {
    const text = `${dose} ${often.text}`;
    return {
      resource: {
        ...request,
        dosageInstruction: [{ text, asNeededBoolean: true, doseAndRate }],
      },
    };
  }

  const start = textOf(form, 'start');
  const days = numberOf(form, 'days');
  if (!isDay(start) || start < today()) {
    return { errors: ['The first day must be today or later.'] };
  }
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    return { errors: [`The number of days must be from 1 to ${MAX_DAYS}.`] };
  }
  return {
    resource: {
      ...request,
      dosageInstruction: [
        {
          text: `${dose} ${often.text} for ${days} ${days === 1 ? 'day' : 'days'}`,
          timing: {
            repeat: {
              frequency: often.times.length,
              period: 1,
              periodUnit: 'd',
              timeOfDay: often.times.map((time) => `${time}:00`),
              // Both days count: 7 days end 6 days after the first.
              boundsPeriod: { start, end: addDays(start, days - 1) },
            },
          },
          doseAndRate,
        },
      ],
    },
  };
}

// ── results ─────────────────────────────────────────────────────────────────

interface Test {
  code: string;
  name: string;
  unit: string;
  category: 'laboratory' | 'vital-signs';
  /** Only values between these are possible. */
  limits?: { min: number; max: number };
}

/**
 * LOINC codes: https://hl7.org/fhir/R4/observation-vitalsigns.html for the
 * vital signs, the others are the ones that the lab report parser uses.
 */
export const TESTS: Test[] = [
  {
    code: BLOOD_PRESSURE,
    name: 'Blood pressure',
    unit: 'mmHg',
    category: 'vital-signs',
  },
  {
    code: '8867-4',
    name: 'Heart rate',
    unit: 'beats/min',
    category: 'vital-signs',
  },
  {
    code: '8310-5',
    name: 'Body temperature',
    unit: '°C',
    category: 'vital-signs',
    // 98.6 was measured in °F.
    limits: { min: 30, max: 45 },
  },
  {
    code: '29463-7',
    name: 'Body weight',
    unit: 'kg',
    category: 'vital-signs',
  },
  {
    code: '1558-6',
    name: 'Fasting blood sugar',
    unit: 'mg/dL',
    category: 'laboratory',
  },
  { code: '4548-4', name: 'HbA1c', unit: '%', category: 'laboratory' },
  { code: '718-7', name: 'Hemoglobin', unit: 'g/dL', category: 'laboratory' },
];

export function readResult(
  form: FormData,
  { visitId, patientId, practitionerId }: VisitContext,
): Result<Observation> {
  const test = TESTS.find(({ code }) => code === textOf(form, 'test'));
  if (!test) {
    return { errors: ['Please choose a test.'] };
  }
  const day = textOf(form, 'day');
  if (!isDay(day) || day > today()) {
    return { errors: ['The day must be a real day, not in the future.'] };
  }
  const quantity = (value: number): Quantity => ({ value, unit: test.unit });
  const observation: Observation = {
    resourceType: 'Observation',
    status: 'final',
    category: [
      {
        coding: [
          {
            system:
              'http://terminology.hl7.org/CodeSystem/observation-category',
            code: test.category,
          },
        ],
      },
    ],
    code: loinc(test.code, test.name),
    subject: { reference: `Patient/${patientId}` },
    performer: [{ reference: `Practitioner/${practitionerId}` }],
    encounter: { reference: `Encounter/${visitId}` },
    // FHIR wants a time. We only know it for a measurement of today.
    effectiveDateTime:
      day === today() ? new Date().toISOString() : `${day}T00:00:00+06:00`,
  };

  if (test.code === BLOOD_PRESSURE) {
    const upper = numberOf(form, 'systolic');
    const lower = numberOf(form, 'diastolic');
    if (!(lower > 0 && upper > lower)) {
      return { errors: ['Please enter both values, the higher one first.'] };
    }
    const component = [upper, lower].map((value, index) => {
      const { code, short } = PRESSURE_PARTS[index];
      return { code: loinc(code, short), valueQuantity: quantity(value) };
    });
    return { resource: { ...observation, component } };
  }

  const value = numberOf(form, 'value');
  if (!(value > 0)) {
    return { errors: ['Please enter the value, a number above 0.'] };
  }
  if (test.limits && (value < test.limits.min || value > test.limits.max)) {
    const { min, max } = test.limits;
    return {
      errors: [`${test.name} must be from ${min} to ${max} ${test.unit}.`],
    };
  }
  const low = numberOf(form, 'low');
  const high = numberOf(form, 'high');
  if (high < low) {
    return { errors: ['The normal range must start with the lower value.'] };
  }
  const range = {
    ...(!Number.isNaN(low) && { low: quantity(low) }),
    ...(!Number.isNaN(high) && { high: quantity(high) }),
  };
  return {
    resource: {
      ...observation,
      valueQuantity: quantity(value),
      ...(Object.keys(range).length > 0 && { referenceRange: [range] }),
    },
  };
}

// ── small helpers ───────────────────────────────────────────────────────────

function loinc(code: string, text: string) {
  return { coding: [{ system: 'http://loinc.org', code }], text };
}

function textOf(form: FormData, name: string): string {
  return String(form.get(name) ?? '').trim();
}

/** NaN if it is empty or not a number: Number('') would be 0. */
function numberOf(form: FormData, name: string): number {
  const text = textOf(form, name);
  const number = text === '' ? NaN : Number(text);
  // JSON has no Infinity.
  return Number.isFinite(number) ? number : NaN;
}
