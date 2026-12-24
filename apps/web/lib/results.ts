import type { Observation, Quantity } from '@medplum/fhirtypes';

/** Blood pressure is one result with two numbers. */
export const BLOOD_PRESSURE = '85354-9';
export const PRESSURE_PARTS = [
  { code: '8480-6', short: 'Systolic', name: 'Systolic (upper value)' },
  { code: '8462-4', short: 'Diastolic', name: 'Diastolic (lower value)' },
];

/** Units as people know them from their report. Others are shown as they are. */
const UNIT_LABELS: Record<string, string> = {
  '10*6/uL': 'million/µL',
  '/uL': '/µL (= /cumm)',
};

export function unitLabel(unit = ''): string {
  return UNIT_LABELS[unit] ?? unit;
}

/** The LOINC code of the test, if it has one. */
export function loincCodeOf({ code }: Observation): string | undefined {
  return code.coding?.find(({ system }) => system === 'http://loinc.org')?.code;
}

export function testName({ code }: Observation): string {
  return code.text ?? code.coding?.[0]?.display ?? 'Unknown test';
}

/** '108 mg/dL', '132/86 mmHg' or 'Positive' */
export function resultText(result: Observation): string {
  const { valueQuantity, valueString, component } = result;
  if (valueQuantity) {
    return `${valueQuantity.value} ${unitLabel(valueQuantity.unit)}`;
  }
  if (component?.length) {
    // In the usual order, whatever the order in the resource.
    const parts =
      loincCodeOf(result) === BLOOD_PRESSURE
        ? PRESSURE_PARTS.map(({ code }) =>
            component.find((c) => c.code.coding?.some((x) => x.code === code)),
          )
        : component;
    const values = parts.map((part) => part?.valueQuantity?.value ?? '?');
    return `${values.join('/')} ${unitLabel(component[0].valueQuantity?.unit)}`;
  }
  return valueString ?? 'No value';
}

/** One side of a range may be open: "up to 200". */
export function rangeText(range?: {
  low?: Quantity;
  high?: Quantity;
}): string | undefined {
  const low = range?.low?.value;
  const high = range?.high?.value;
  if (low !== undefined && high !== undefined) return `${low} to ${high}`;
  if (high !== undefined) return `up to ${high}`;
  if (low !== undefined) return `from ${low}`;
}
