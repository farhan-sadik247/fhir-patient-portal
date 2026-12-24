import type { MedicationRequest } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import { PrescriptionList } from '@/components/prescription-list';
import { searchFhir } from '@/lib/fhir';
import { isCurrent } from '@/lib/prescriptions';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'My prescriptions' };

export default async function PrescriptionsPage() {
  await requireRole('patient');
  const { resources } = await searchFhir<MedicationRequest>(
    'MedicationRequest',
    { _count: '100' },
  );
  const current = resources.filter(isCurrent);
  const past = resources.filter((request) => !isCurrent(request));

  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-2xl font-semibold">My prescriptions</h1>
      <section className="space-y-3">
        <h2 className="font-semibold">Current</h2>
        {current.length === 0 && <p>You have no current prescriptions.</p>}
        <PrescriptionList requests={current} />
      </section>
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Past</h2>
          <PrescriptionList requests={past} />
        </section>
      )}
    </div>
  );
}
