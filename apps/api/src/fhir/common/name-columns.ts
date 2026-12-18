import type { HumanName } from '@medplum/fhirtypes';

/** The two name search columns that Patient and Practitioner tables share. */
export interface NameColumns {
  family: string | null;
  given: string | null;
}

/**
 * FHIR names → search columns. A person can have several names (official,
 * maiden...), so each column holds ALL of them, space-separated:
 * [{ family: "Hossain", given: ["Rahim"] }, { family: "Khan" }]
 * → { family: "Hossain Khan", given: "Rahim" }
 */
export function toNameColumns(names: HumanName[] = []): NameColumns {
  return {
    family: joinOrNull(names.map((name) => name.family)),
    given: joinOrNull(names.flatMap((name) => name.given ?? [])),
  };
}

/** ["Hossain", undefined, "Khan"] → "Hossain Khan"; nothing left → null. */
function joinOrNull(parts: (string | undefined)[]): string | null {
  const words = parts.filter((part): part is string => Boolean(part?.trim()));
  return words.length > 0 ? words.join(' ') : null;
}
