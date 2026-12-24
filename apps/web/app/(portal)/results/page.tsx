import type { Observation } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDay } from '@/lib/dates';
import { searchFhir } from '@/lib/fhir';
import { loincCodeOf, rangeText, resultText, testName } from '@/lib/results';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'My results' };

const PAGE_SIZE = 100;

export default async function ResultsPage() {
  await requireRole('patient');
  // Only `final`: what you haven't checked yet is under "Lab reports".
  const { total, resources } = await searchFhir<Observation>('Observation', {
    status: 'final',
    _count: String(PAGE_SIZE),
  });
  const tests = groupByTest(resources);

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">My results</h1>
      {tests.length === 0 && (
        <p>
          You have no results yet.{' '}
          <Link href="/uploads" className="text-teal-700 underline">
            Upload a lab report
          </Link>
        </p>
      )}
      <ul className="space-y-3">
        {tests.map(([latest, ...older]) => (
          <li
            key={latest.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <LatestResult result={latest} />
            {loincCodeOf(latest) && (
              <Link
                href={`/results/${loincCodeOf(latest)}`}
                className="text-teal-700 underline"
              >
                {older.length > 0 ? `History (${older.length + 1})` : 'Details'}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {total > PAGE_SIZE && (
        <p className="text-sm text-slate-600">
          Based on your {PAGE_SIZE} newest results of {total}.
        </p>
      )}
    </div>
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
