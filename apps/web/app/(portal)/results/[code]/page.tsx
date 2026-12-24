import type { Metadata } from 'next';
import { ResultHistory } from '@/components/result-history';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'Result history' };

export default async function ResultHistoryPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  await requireRole('patient');
  const { code } = await params;

  return (
    <div className="max-w-2xl space-y-6">
      <ResultHistory
        code={code}
        back={{ href: '/results', label: 'All results' }}
      />
      <p className="text-sm text-slate-600">
        This page describes your numbers. It is not a diagnosis: talk to your
        doctor about what they mean.
      </p>
    </div>
  );
}
