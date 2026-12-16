export interface ParsedReference {
  type: string;
  id: string;
}

// "Type/id": the type starts with a capital letter; the id follows FHIR's id rule
// (letters, digits, '-' and '.', 1 to 64 characters). https://hl7.org/fhir/R4/datatypes.html#id
const RELATIVE_REFERENCE = /^([A-Z][A-Za-z]+)\/([A-Za-z0-9\-.]{1,64})$/;

/**
 * Splits a relative FHIR reference such as `"Patient/abc"` into `{ type, id }`.
 * See https://hl7.org/fhir/R4/references.html
 *
 * Returns `undefined` (never throws) when the string isn't a relative
 * reference, or isn't of `expectedType`. The caller decides what that means:
 * a 400 for client input, a bug for our own data.
 *
 * Out of scope on purpose: absolute URLs (`http://other-server/fhir/Patient/1`)
 * and contained references (`#med1`).
 */
export function parseReference(
  reference: string,
  expectedType?: string,
): ParsedReference | undefined {
  const match = RELATIVE_REFERENCE.exec(reference);
  if (!match) {
    return undefined;
  }

  const [, type, id] = match;
  if (expectedType && type !== expectedType) {
    return undefined;
  }

  return { type, id };
}
