import type { Metadata } from 'next';
import Link from 'next/link';
import { apiOrNotFound } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import type { Upload } from '@/lib/types';
import { requireRole } from '@/lib/user';
import { RefreshWhileWaiting } from './refresh-while-waiting';
import { ResultDetails } from './result-details';
import { ReviewForm } from './review-form';

export const metadata: Metadata = { title: 'Your lab report' };

export default async function UploadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole('patient');
  const { id } = await params;
  const upload = await apiOrNotFound<Upload>(
    `/api/uploads/${encodeURIComponent(id)}`,
  );

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Your lab report</h1>
        <p className="text-sm text-slate-600">
          Uploaded on {formatDay(upload.createdAt)}
        </p>
      </div>
      <UploadContent upload={upload} />
      <UnreadLines lines={upload.unmatched} />
    </div>
  );
}

/** One screen for every status of the upload. */
function UploadContent({ upload }: { upload: Upload }) {
  switch (upload.status) {
    case 'pending':
    case 'processing':
      return <RefreshWhileWaiting />;
    case 'needs_review':
      return <ReviewForm uploadId={upload.id} results={upload.observations} />;
    case 'confirmed':
      return (
        <>
          <p role="status" className="rounded-lg bg-teal-50 p-3 text-teal-900">
            Done. You checked these results.
          </p>
          <ul className="space-y-3">
            {upload.observations.map((result) => (
              <li
                key={result.id}
                className="rounded-lg border border-slate-200 bg-white p-4"
              >
                <ResultDetails result={result} />
                <p className="mt-1 text-sm font-medium">
                  {result.status === 'final' ? 'Confirmed' : 'Not used'}
                </p>
              </li>
            ))}
          </ul>
        </>
      );
    case 'failed':
      return (
        <div role="alert" className="space-y-2 rounded-lg bg-red-50 p-4">
          <p className="font-medium text-red-900">
            We could not read this report
          </p>
          <p className="text-red-800">{upload.error}</p>
          <Link href="/uploads" className="text-teal-700 underline">
            Upload another file
          </Link>
        </div>
      );
  }
}

function UnreadLines({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Lines we could not read</h2>
      <p className="text-sm text-slate-600">
        These may be results too. They are not saved, so keep your report.
      </p>
      <ul className="list-disc space-y-1 pl-5 font-mono text-sm">
        {lines.map((line, index) => (
          // The same line can be there twice, and the list never changes.
          <li key={index}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
