import type { Observation } from '@medplum/fhirtypes';
import { formatDay } from '@/lib/dates';
import { rangeText, resultText, testName } from '@/lib/results';

/** Name, value, range and date of one result. */
export function ResultDetails({ result }: { result: Observation }) {
  const range = rangeText(result.referenceRange?.[0]);
  const measured = result.effectiveDateTime;

  return (
    <span className="block">
      <span className="font-medium">
        {testName(result)}: {resultText(result)}
      </span>
      <span className="block text-sm text-slate-600">
        {range && `Normal range: ${range}. `}
        {measured && `Sample taken on ${formatDay(measured)}`}
      </span>
    </span>
  );
}
