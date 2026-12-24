import type { Metadata } from 'next';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatDay, today } from '@/lib/dates';
import type { Upload, UploadSummary } from '@/lib/types';
import { requireRole } from '@/lib/user';
import { UploadForm } from './upload-form';

export const metadata: Metadata = { title: 'Lab reports' };

const STATUS_LABELS: Record<Upload['status'], string> = {
  pending: 'Waiting',
  processing: 'Being read',
  needs_review: 'Please check the results',
  confirmed: 'Done',
  failed: 'Could not be read',
};

export default async function UploadPage() {
  await requireRole('patient');
  const uploads = await api<UploadSummary[]>('/api/uploads');

  return (
    <div className="max-w-md space-y-8">
      <h1 className="text-2xl font-semibold">Lab reports</h1>
      <section className="space-y-3">
        <h2 className="font-semibold">Upload a new one</h2>
        <UploadForm today={today()} />
      </section>
      {uploads.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Your uploads</h2>
          <ul className="space-y-2">
            {uploads.map(({ id, status, sampleDate, createdAt }) => (
              <li key={id}>
                <Link
                  href={`/uploads/${id}`}
                  className="block rounded-lg border border-slate-200 bg-white p-3 hover:border-teal-600"
                >
                  <span
                    className={status === 'needs_review' ? 'font-semibold' : ''}
                  >
                    {STATUS_LABELS[status]}
                  </span>
                  <span className="block text-sm text-slate-600">
                    Sample of {formatDay(sampleDate)}, uploaded on{' '}
                    {formatDay(createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
