import type { Observation } from '@medplum/fhirtypes';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { searchFhir } from '@/lib/fhir';
import {
  BLOOD_PRESSURE,
  PRESSURE_PARTS,
  rangeText,
  resultText,
  testName,
  unitLabel,
} from '@/lib/results';
import type { Trend } from '@/lib/types';
import { TrendChart } from './trend-chart';

/** All results of one test: charts and a table. For patients and doctors. */
export async function ResultHistory({
  code,
  patientId,
  back,
}: {
  /** From the URL, so it can be anything. */
  code: string;
  /** Whose results. Patients leave it out: they only get their own. */
  patientId?: string;
  back: { href: string; label: string };
}) {
  if (!/^\d{1,7}-\d$/.test(code)) {
    notFound();
  }
  const whose: Record<string, string> = patientId ? { patient: patientId } : {};
  // Two numbers in one result: two charts.
  const parts =
    code === BLOOD_PRESSURE ? PRESSURE_PARTS : [{ code, name: undefined }];
  const [{ resources: results }, trends] = await Promise.all([
    searchFhir<Observation>('Observation', {
      ...whose,
      code,
      status: 'final',
      _count: '100',
    }),
    Promise.all(parts.map((part) => findTrend({ ...whose, code: part.code }))),
  ]);
  if (results.length === 0) {
    notFound();
  }
  const latest = results[0];

  return (
    <>
      <div>
        <Link href={back.href} className="text-sm text-teal-700 underline">
          {back.label}
        </Link>
        <h1 className="text-2xl font-semibold">{testName(latest)}</h1>
      </div>
      {parts.map((part, index) => (
        <TrendCard
          key={part.code}
          title={part.name ?? testName(latest)}
          heading={part.name}
          trend={trends[index]}
          range={part.name ? undefined : latest.referenceRange?.[0]}
        />
      ))}
      <HistoryTable results={results} />
    </>
  );
}

/** undefined if FastAPI is down: the table still works without it. */
async function findTrend(
  params: Record<string, string>,
): Promise<Trend | undefined> {
  try {
    return await api<Trend>(
      `/api/insights/trends?${new URLSearchParams(params)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return undefined;
    throw error;
  }
}

function TrendCard({
  title,
  heading,
  trend,
  range,
}: {
  title: string;
  heading?: string;
  trend?: Trend;
  range?: NonNullable<Observation['referenceRange']>[number];
}) {
  if (!trend) {
    return (
      <p className="rounded-lg bg-slate-100 p-4">
        The chart is not available right now. The results are in the table.
      </p>
    );
  }
  // A limit in another unit doesn't belong in this chart.
  const limit = (side?: { value?: number; unit?: string }) =>
    side?.unit === trend.unit ? side?.value : undefined;

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {heading && <h2 className="font-semibold">{heading}</h2>}
      <p>{trend.summary}</p>
      {trend.points.length > 1 && (
        <>
          <p className="text-sm text-slate-600">
            In {unitLabel(trend.unit ?? '')}
            {range && '. Dashed lines: the normal range of the latest report'}
          </p>
          <TrendChart
            title={title}
            unit={unitLabel(trend.unit ?? '')}
            points={trend.points}
            low={limit(range?.low)}
            high={limit(range?.high)}
          />
        </>
      )}
      {trend.skippedCount > 0 && (
        <p className="text-sm text-slate-600">
          {trend.skippedCount} result(s) in another unit are only in the table.
        </p>
      )}
    </section>
  );
}

function HistoryTable({ results }: { results: Observation[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-left">
        <caption className="sr-only">All results, newest first</caption>
        <thead className="border-b border-slate-200 text-sm text-slate-600">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              Date
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Result
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Normal range
            </th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr
              key={result.id}
              className="border-b border-slate-100 last:border-0"
            >
              <td className="px-4 py-2">
                {result.effectiveDateTime &&
                  formatDay(result.effectiveDateTime)}
              </td>
              <td className="px-4 py-2 font-medium">{resultText(result)}</td>
              <td className="px-4 py-2">
                {rangeText(result.referenceRange?.[0]) ?? '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
