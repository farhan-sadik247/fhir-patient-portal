import { z } from 'zod';
import { parseReference } from './reference.js';
import { isUuid, parsePartialDate } from './search-params.js';

/**
 * Zod schemas for the FHIR datatypes that several resources use.
 * https://hl7.org/fhir/R4/datatypes.html
 * Objects are `looseObject`: fields we don't check are kept, not dropped.
 */

/** https://hl7.org/fhir/R4/valueset-name-use.html */
const NAME_USES = [
  'usual',
  'official',
  'temp',
  'nickname',
  'anonymous',
  'old',
  'maiden',
] as const;

/** https://hl7.org/fhir/R4/valueset-contact-point-system.html */
const CONTACT_SYSTEMS = [
  'phone',
  'fax',
  'email',
  'pager',
  'url',
  'sms',
  'other',
] as const;

/** https://hl7.org/fhir/R4/valueset-contact-point-use.html */
const CONTACT_USES = ['home', 'work', 'temp', 'old', 'mobile'] as const;

/** FHIR strings must not be empty. https://hl7.org/fhir/R4/datatypes.html#string */
export const fhirString = z
  .string()
  .trim()
  .min(1, { error: 'must not be empty' });

/**
 * FHIR `date`: YYYY, YYYY-MM or YYYY-MM-DD, and a real date (no Feb 30).
 * https://hl7.org/fhir/R4/datatypes.html#date
 * parsePartialDate is the same check the birthdate search uses (Lesson 15).
 */
export const fhirDate = z
  .string()
  .refine((value) => !!parsePartialDate(value), {
    error: 'must be a real date as YYYY, YYYY-MM or YYYY-MM-DD',
  });

/**
 * FHIR `instant`: date, time with seconds, and a time zone (`Z` or `+06:00`).
 * Without a zone, "10:00" could be any moment, so FHIR requires it.
 * https://hl7.org/fhir/R4/datatypes.html#instant
 * z.iso.datetime checks that the date is real, but allows missing seconds.
 */
const isoDateTime = z.iso.datetime({ offset: true });
export const fhirInstant = z
  .string()
  .refine(
    (value) =>
      isoDateTime.safeParse(value).success && /T\d\d:\d\d:\d\d/.test(value),
    { error: 'must be a date and time with a zone, e.g. 2026-12-20T04:00:00Z' },
  );

/** True for "Type/<UUID>" of the given type. Our ids are always UUIDs. */
export function isReferenceTo(type: string, reference: string): boolean {
  const id = parseReference(reference, type)?.id;
  return id !== undefined && isUuid(id);
}

/** A required reference to one `type`. */
export const referenceTo = (type: string) =>
  z.looseObject({
    reference: z.string().refine((value) => isReferenceTo(type, value), {
      error: `must be ${type}/<UUID>`,
    }),
  });

/** True if exactly one reference is a `type`, and its id is a UUID. */
export function hasExactlyOne(
  type: string,
  references: (string | undefined)[],
): boolean {
  const ofType = references.filter((ref) => ref?.startsWith(`${type}/`));
  return ofType.length === 1 && isReferenceTo(type, ofType[0] ?? '');
}

/** https://hl7.org/fhir/R4/datatypes.html#HumanName */
export const humanName = z
  .looseObject({
    use: z.enum(NAME_USES).optional(),
    family: fhirString.optional(),
    given: z.array(fhirString).optional(),
  })
  .refine((name) => name.family || (name.given?.length ?? 0) > 0, {
    error: 'needs a family or a given name',
  });

/** https://hl7.org/fhir/R4/datatypes.html#ContactPoint */
export const contactPoint = z.looseObject({
  system: z.enum(CONTACT_SYSTEMS).optional(),
  value: fhirString.optional(),
  use: z.enum(CONTACT_USES).optional(),
});

/**
 * A concept such as "MBBS": plain `text`, codes from a code system, or both.
 * FHIR doesn't allow empty elements, so at least one must be there.
 * https://hl7.org/fhir/R4/datatypes.html#CodeableConcept
 */
export const codeableConcept = z
  .looseObject({
    text: fhirString.optional(),
    coding: z
      .array(
        z.looseObject({
          system: fhirString.optional(),
          code: fhirString.optional(),
          display: fhirString.optional(),
        }),
      )
      .optional(),
  })
  .refine((concept) => concept.text || (concept.coding?.length ?? 0) > 0, {
    error: 'needs a text or a coding',
  });
