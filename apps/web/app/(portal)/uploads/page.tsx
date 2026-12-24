import type { Metadata } from 'next';
import { today } from '@/lib/dates';
import { requireRole } from '@/lib/user';
import { UploadForm } from './upload-form';

export const metadata: Metadata = { title: 'Upload a lab report' };

export default async function UploadPage() {
  await requireRole('patient');

  return (
    <div className="max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">Upload a lab report</h1>
      <UploadForm today={today()} />
    </div>
  );
}
