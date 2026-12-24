import type { Observation, Quantity } from '@medplum/fhirtypes';
import { formatDay } from '@/lib/dates';

/** Units as people know them from their report. Others are shown as they are. */
const UNIT_LABELS: Record<string, string> = {
  '10*6/uL': 'million/µL',
  '/uL': '/µL (= /cumm)',
};

/** Name, value, range and date of one result. */
export function ResultDetails({ result }: { result: Observation }) {
  const { code, valueQuantity, referenceRange, effectiveDateTime } = result;
  const range = rangeText(referenceRange?.[0]);
  const unit = valueQuantity?.unit ?? '';

  return (
    <span className="block">
      <span className="font-medium">
        {code.text ?? code.coding?.[0]?.display ?? 'Unknown test'}:{' '}
        {valueQuantity?.value} {UNIT_LABELS[unit] ?? unit}
      </span>
      <span className="block text-sm text-slate-600">
        {range && `Normal range: ${range}. `}
        {effectiveDateTime && `Sample taken on ${formatDay(effectiveDateTime)}`}
      </span>
    </span>
  );
}

/** One side of a range may be open: "under 200". */
function rangeText(range?: {
  low?: Quantity;
  high?: Quantity;
}): string | undefined {
  const low = range?.low?.value;
  const high = range?.high?.value;
  if (low !== undefined && high !== undefined) return `${low} to ${high}`;
  if (high !== undefined) return `up to ${high}`;
  if (low !== undefined) return `from ${low}`;
}
