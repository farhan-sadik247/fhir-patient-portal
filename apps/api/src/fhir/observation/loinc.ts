import type { CodeableConcept } from '@medplum/fhirtypes';

/** LOINC: the worldwide list of codes for tests and measurements. */
export const LOINC = 'http://loinc.org';

/** Blood pressure is one Observation with these two as components. */
export const BLOOD_PRESSURE = '85354-9';
export const SYSTOLIC = '8480-6';
export const DIASTOLIC = '8462-4';

/** The LOINC code of a concept, or `undefined` if it has none. */
export function loincCode(concept?: CodeableConcept): string | undefined {
  return concept?.coding?.find((coding) => coding.system === LOINC)?.code;
}
