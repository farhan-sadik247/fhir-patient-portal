import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import {
  BLOOD_PRESSURE,
  DIASTOLIC,
  SYSTOLIC,
  loincCode,
} from '../fhir/observation/loinc.js';

/**
 * One number at one moment: the only parts of an Observation that FastAPI
 * needs. No ids, no patient, no notes.
 */
export type Reading = Pick<
  FhirObservation,
  'effectiveDateTime' | 'valueQuantity' | 'referenceRange'
>;

/** The `code` column to search for. The two pressures are inside a panel. */
export function storedCode(code: string): string {
  return code === SYSTOLIC || code === DIASTOLIC ? BLOOD_PRESSURE : code;
}

/** The reading for this code, or undefined if the result is not a number. */
export function toReading(
  observation: FhirObservation,
  code: string,
): Reading | undefined {
  const { effectiveDateTime } = observation;

  if (loincCode(observation.code) === code) {
    const { valueQuantity, referenceRange } = observation;
    return (
      valueQuantity && { effectiveDateTime, valueQuantity, referenceRange }
    );
  }
  const part = observation.component?.find((c) => loincCode(c.code) === code);
  return (
    part?.valueQuantity && {
      effectiveDateTime,
      valueQuantity: part.valueQuantity,
      referenceRange: part.referenceRange,
    }
  );
}
