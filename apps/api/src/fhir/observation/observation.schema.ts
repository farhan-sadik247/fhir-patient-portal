import { z } from 'zod';
import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import {
  codeableConcept,
  fhirInstant,
  fhirString,
  hasExactlyOne,
  referenceTo,
} from '../common/datatypes.schema.js';
import {
  BLOOD_PRESSURE,
  DIASTOLIC,
  LOINC,
  LOINC_PATTERN,
  SYSTOLIC,
  loincCode,
} from './loinc.js';

/**
 * The statuses we use, out of FHIR's eight. `preliminary` = not checked yet.
 * https://hl7.org/fhir/R4/valueset-observation-status.html
 */
export const OBSERVATION_STATUSES = [
  'preliminary',
  'final',
  'cancelled',
] as const;

/** https://hl7.org/fhir/R4/valueset-observation-category.html */
export const OBSERVATION_CATEGORIES = ['laboratory', 'vital-signs'] as const;
const CATEGORY_SYSTEM =
  'http://terminology.hl7.org/CodeSystem/observation-category';

/** Exactly one category, with exactly one code. */
const category = z
  .array(
    z.looseObject({
      coding: z
        .array(
          z.looseObject({
            system: z.literal(CATEGORY_SYSTEM, {
              error: `must be "${CATEGORY_SYSTEM}"`,
            }),
            code: z.enum(OBSERVATION_CATEGORIES),
          }),
        )
        .length(1, { error: 'needs exactly one coding' }),
    }),
  )
  .length(1, { error: 'needs exactly one category' });

/** Which test it is: a LOINC code, a text, or both. */
const testCode = codeableConcept
  .refine(
    (concept) =>
      (concept.coding ?? []).filter((c) => c.system === LOINC).length <= 1,
    { error: 'at most one LOINC code', path: ['coding'] },
  )
  .refine(
    (concept) => {
      const hasLoinc = concept.coding?.some((c) => c.system === LOINC);
      return !hasLoinc || LOINC_PATTERN.test(loincCode(concept) ?? '');
    },
    { error: 'must have a LOINC code like 1558-6', path: ['coding'] },
  );

/** A number with its unit. 108 alone could be mg/dL or mmol/L. */
const quantity = z.looseObject({ value: z.number(), unit: fhirString });

const component = z.looseObject({ code: testCode, valueQuantity: quantity });

/** The normal range, e.g. 70–100 mg/dL. One side may be open ("under 200"). */
const referenceRange = z
  .looseObject({
    low: quantity.optional(),
    high: quantity.optional(),
    text: fhirString.optional(),
  })
  .refine((range) => range.low || range.high || range.text, {
    error: 'needs a low, a high or a text',
  })
  .refine(({ low, high }) => !(low && high && high.value < low.value), {
    error: 'must not be below low',
    path: ['high'],
  });

/**
 * The body of POST and PUT /fhir/Observation: one measured result.
 * https://hl7.org/fhir/R4/observation.html
 */
export const observationSchema = z
  .looseObject({
    resourceType: z.literal('Observation', { error: 'must be "Observation"' }),
    id: z.string().optional(),
    meta: z.looseObject({}).optional(),
    status: z.enum(OBSERVATION_STATUSES),
    category,
    code: testCode,
    subject: referenceTo('Patient'),
    // Who recorded it. Others (the laboratory) are allowed and kept.
    performer: z
      .array(z.looseObject({ reference: fhirString.optional() }))
      .refine(
        (list) => {
          const references = list.map((p) => p.reference);
          return (
            !references.some((ref) => ref?.startsWith('Practitioner/')) ||
            hasExactlyOne('Practitioner', references)
          );
        },
        { error: 'at most one Practitioner/<UUID>' },
      )
      .optional(),
    encounter: referenceTo('Encounter').optional(),
    // When it was measured.
    effectiveDateTime: fhirInstant,
    // The result: a number, a text ("Positive") or several parts.
    valueQuantity: quantity.optional(),
    valueString: fhirString.optional(),
    component: z
      .array(component)
      .min(1, { error: 'must not be empty' })
      .optional(),
    referenceRange: z.array(referenceRange).optional(),
  })
  .refine((o) => countResults(o) <= 1, {
    error: 'only one of valueQuantity, valueString and component',
  })
  .refine((o) => o.status === 'cancelled' || countResults(o) > 0, {
    error: 'needs a valueQuantity, a valueString or a component',
  })
  // 120 without the 80 is not a blood pressure.
  .refine(
    (o) =>
      loincCode(o.code) !== BLOOD_PRESSURE ||
      o.status === 'cancelled' ||
      hasBothPressures(o.component ?? []),
    {
      error: `a blood pressure needs one systolic (${SYSTOLIC}) and one diastolic (${DIASTOLIC})`,
      path: ['component'],
    },
  );

function countResults(o: {
  valueQuantity?: unknown;
  valueString?: unknown;
  component?: unknown;
}): number {
  return [o.valueQuantity, o.valueString, o.component].filter(
    (result) => result !== undefined,
  ).length;
}

function hasBothPressures(
  components: { code: z.infer<typeof testCode> }[],
): boolean {
  const codes = components.map((part) => loincCode(part.code));
  return [SYSTOLIC, DIASTOLIC].every(
    (wanted) => codes.filter((code) => code === wanted).length === 1,
  );
}

/** What the schema lets through. */
export type ObservationInput = z.infer<typeof observationSchema>;

/** Compile-time check that the input is valid FHIR (see patientSchema). */
type AssertTrue<T extends true> = T;
export type ObservationInputIsFhir = AssertTrue<
  ObservationInput extends FhirObservation ? true : false
>;
