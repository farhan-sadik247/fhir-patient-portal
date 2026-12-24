import type { Observation } from '@medplum/fhirtypes';
import Link from 'next/link';
import { formatDay } from '@/lib/dates';
import { loincCodeOf, rangeText, resultText, testName } from '@/lib/results';

/** One card for each test: the latest result, and a link to all of them. */
export function LatestResults({
  results,
  historyPath,
}: {
  /** The newest first, as the API sends them. */
  results: Observation[];
  /** The LOINC code of the test is added: '/results' → '/results/718-7'. */
  historyPath: string;
}) {
  return (
    <ul className="space-y-3">
      {groupByTest(results).map(([latest, ...older]) => (
        <li
          key={latest.id}
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <LatestResult result={latest} />
          {loincCodeOf(latest) && (
            <Link
              href={`${historyPath}/${loincCodeOf(latest)}`}
              className="text-teal-700 underline"
            >
              {older.length > 0 ? `History (${older.length + 1})` : 'Details'}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function LatestResult({ result }: { result: Observation }) {
  const range = rangeText(result.referenceRange?.[0]);
  return (
    <div>
      <p className="font-medium">{testName(result)}</p>
      <p>{resultText(result)}</p>
      <p className="text-sm text-slate-600">
        {result.effectiveDateTime && formatDay(result.effectiveDateTime)}
        {range && ` · Normal range: ${range}`}
      </p>
    </div>
  );
}

/**
 * One group for each test. The API sorts by the newest first, and a Map keeps
 * that order: the first of every group is the latest.
 */
function groupByTest(results: Observation[]): Observation[][] {
  const groups = new Map<string, Observation[]>();
  for (const result of results) {
    // Labs write names differently, so the code comes first.
    const key = loincCodeOf(result) ?? testName(result);
    groups.set(key, [...(groups.get(key) ?? []), result]);
  }
  return [...groups.values()];
}
