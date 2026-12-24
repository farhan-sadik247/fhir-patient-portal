import type { Patient } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import { ResultHistory } from '@/components/result-history';
import { apiOrNotFound } from '@/lib/api';
import { patientName } from '@/lib/fhir';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'Result history' };

export default async function PatientResultHistoryPage({
  params,
}: {
  params: Promise<{ id: string; code: string }>;
}) {
  await requireRole('practitioner');
  const { id: rawId, code } = await params;
  const id = encodeURIComponent(rawId);
  const patient = await apiOrNotFound<Patient>(`/fhir/Patient/${id}`);

  return (
    <div className="max-w-2xl space-y-6">
      <ResultHistory
        code={code}
        patientId={id}
        back={{ href: `/patients/${id}`, label: patientName(patient) }}
      />
    </div>
  );
}
