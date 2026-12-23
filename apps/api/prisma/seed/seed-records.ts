import type {
  Dosage,
  MedicationRequest as FhirMedicationRequest,
  Observation as FhirObservation,
} from '@medplum/fhirtypes';
import { DAY_MS, addDays, dayInDhaka } from '../../src/common/dhaka-time.js';
import {
  BLOOD_PRESSURE,
  DIASTOLIC,
  LOINC,
  SYSTOLIC,
} from '../../src/fhir/observation/loinc.js';
import { FARZANA, KAMAL, MITU, NUSRAT, RAHIM, TANVIR } from './seed-visits.js';

/**
 * Fake prescriptions and results for the visits that took place. All dates
 * are relative to the visit. Medicines and values are made up.
 */
export interface SeedPrescription {
  medicine: string;
  amount: number;
  unit: string;
  /** Starts the day after the visit. Left out = "when needed". */
  schedule?: { times: string[]; days: number };
}

export type SeedResult = {
  /** Measured this many days before the visit. Left out = during it. */
  daysBefore?: number;
} & (
  | { test: 'sugar' | 'hemoglobin'; value: number }
  | { test: 'pressure'; systolic: number; diastolic: number }
);

export interface SeedRecords {
  doctor: string; // the visit: doctor + patient, as in VISITS
  patient: string;
  prescriptions: SeedPrescription[];
  results: SeedResult[];
}

export const RECORDS: SeedRecords[] = [
  {
    doctor: NUSRAT,
    patient: RAHIM,
    prescriptions: [
      {
        medicine: 'Amlodipine 5 mg tablet',
        amount: 1,
        unit: 'tablet',
        schedule: { times: ['08:30:00'], days: 60 },
      },
      { medicine: 'Paracetamol 500 mg tablet', amount: 1, unit: 'tablet' },
    ],
    results: [
      { test: 'pressure', systolic: 152, diastolic: 96 },
      { test: 'hemoglobin', value: 14.1 },
    ],
  },
  {
    doctor: NUSRAT,
    patient: KAMAL,
    prescriptions: [
      {
        medicine: 'Metformin 500 mg tablet',
        amount: 1,
        unit: 'tablet',
        schedule: { times: ['08:00:00', '20:00:00'], days: 90 },
      },
      {
        // Over before the seed runs: an example of a completed one.
        medicine: 'Amoxicillin 500 mg capsule',
        amount: 1,
        unit: 'capsule',
        schedule: { times: ['07:00:00', '15:00:00', '23:00:00'], days: 7 },
      },
    ],
    results: [
      // Three of the same test: enough to draw a line.
      { test: 'sugar', value: 168, daysBefore: 60 },
      { test: 'sugar', value: 151, daysBefore: 30 },
      { test: 'sugar', value: 132 },
      { test: 'pressure', systolic: 128, diastolic: 82 },
    ],
  },
  {
    doctor: TANVIR,
    patient: KAMAL,
    prescriptions: [
      {
        medicine: 'Aspirin 75 mg tablet',
        amount: 1,
        unit: 'tablet',
        schedule: { times: ['21:00:00'], days: 30 },
      },
    ],
    results: [{ test: 'pressure', systolic: 138, diastolic: 88 }],
  },
  {
    doctor: FARZANA,
    patient: MITU,
    prescriptions: [
      {
        medicine: 'Paracetamol syrup 120 mg/5 ml',
        amount: 5,
        unit: 'ml',
        schedule: { times: ['08:00:00', '14:00:00', '20:00:00'], days: 5 },
      },
    ],
    results: [{ test: 'hemoglobin', value: 11.2 }],
  },
];

/** The saved visit the records belong to. */
export interface SavedVisit {
  encounterId: string;
  patientId: string;
  practitionerId: string;
  start: Date;
}

const OFTEN = ['once', 'twice', 'three times'];

export function seedPrescription(
  { medicine, amount, unit, schedule }: SeedPrescription,
  visit: SavedVisit,
  now: Date,
): FhirMedicationRequest {
  const firstDay = addDays(dayInDhaka(visit.start), 1);
  // Both days are included, so 7 days end 6 days after the first.
  const lastDay = schedule && addDays(firstDay, schedule.days - 1);
  const isOver = lastDay !== undefined && lastDay < dayInDhaka(now);
  const howToTake: Dosage = schedule
    ? {
        text: `${amount} ${unit} ${OFTEN[schedule.times.length - 1]} a day for ${schedule.days} days`,
        timing: {
          repeat: {
            frequency: schedule.times.length,
            period: 1,
            periodUnit: 'd',
            timeOfDay: schedule.times,
            boundsPeriod: { start: firstDay, end: lastDay },
          },
        },
      }
    : { text: `${amount} ${unit} when needed`, asNeededBoolean: true };

  return {
    resourceType: 'MedicationRequest',
    status: isOver ? 'completed' : 'active',
    intent: 'order',
    medicationCodeableConcept: { text: medicine },
    subject: { reference: `Patient/${visit.patientId}` },
    requester: { reference: `Practitioner/${visit.practitionerId}` },
    encounter: { reference: `Encounter/${visit.encounterId}` },
    authoredOn: visit.start.toISOString(),
    dosageInstruction: [
      {
        ...howToTake,
        doseAndRate: [{ doseQuantity: { value: amount, unit } }],
      },
    ],
  };
}

const NUMBER_TESTS = {
  sugar: {
    code: '1558-6',
    text: 'Fasting blood sugar',
    unit: 'mg/dL',
    low: 70,
    high: 100,
  },
  hemoglobin: {
    code: '718-7',
    text: 'Hemoglobin',
    unit: 'g/dL',
    low: 12,
    high: 17,
  },
};

export function seedResult(
  result: SeedResult,
  visit: SavedVisit,
): FhirObservation {
  const { daysBefore = 0 } = result;
  const measured = new Date(visit.start.getTime() - daysBefore * DAY_MS);
  const isPressure = result.test === 'pressure';

  return {
    resourceType: 'Observation',
    status: 'final',
    category: [
      {
        coding: [
          {
            system:
              'http://terminology.hl7.org/CodeSystem/observation-category',
            code: isPressure ? 'vital-signs' : 'laboratory',
          },
        ],
      },
    ],
    subject: { reference: `Patient/${visit.patientId}` },
    performer: [{ reference: `Practitioner/${visit.practitionerId}` }],
    // An older result was not measured in this visit.
    ...(daysBefore === 0 && {
      encounter: { reference: `Encounter/${visit.encounterId}` },
    }),
    effectiveDateTime: measured.toISOString(),
    ...valueOf(result),
  };
}

/** Which test it is, and its value. */
function valueOf(
  result: SeedResult,
): Pick<
  FhirObservation,
  'code' | 'valueQuantity' | 'referenceRange' | 'component'
> {
  if (result.test === 'pressure') {
    const part = (code: string, text: string, value: number) => ({
      code: { coding: [{ system: LOINC, code }], text },
      valueQuantity: { value, unit: 'mmHg' },
    });
    return {
      code: {
        coding: [{ system: LOINC, code: BLOOD_PRESSURE }],
        text: 'Blood pressure',
      },
      component: [
        part(SYSTOLIC, 'Systolic', result.systolic),
        part(DIASTOLIC, 'Diastolic', result.diastolic),
      ],
    };
  }

  const { code, text, unit, low, high } = NUMBER_TESTS[result.test];
  return {
    code: { coding: [{ system: LOINC, code }], text },
    valueQuantity: { value: result.value, unit },
    referenceRange: [
      { low: { value: low, unit }, high: { value: high, unit } },
    ],
  };
}
