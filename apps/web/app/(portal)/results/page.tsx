import type { Observation } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LatestResults } from '@/components/latest-results';
import { searchFhir } from '@/lib/fhir';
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

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">My results</h1>
      {resources.length === 0 && (
        <p>
          You have no results yet.{' '}
          <Link href="/uploads" className="text-teal-700 underline">
            Upload a lab report
          </Link>
        </p>
      )}
      <LatestResults results={resources} historyPath="/results" />
      {total > PAGE_SIZE && (
        <p className="text-sm text-slate-600">
          Based on your {PAGE_SIZE} newest results of {total}.
        </p>
      )}
    </div>
  );
}
