import type { Patient } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { Button, Field } from '@/components/form';
import { formatDay } from '@/lib/dates';
import { patientName, searchFhir } from '@/lib/fhir';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'My patients' };

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[] }>;
}) {
  await requireRole('practitioner');
  const name = [(await searchParams).name].flat()[0]?.trim() ?? '';
  // No filter for "mine": the API gives a doctor only their own patients.
  const { total, resources: patients } = await searchFhir<Patient>('Patient', {
    _count: '50',
    ...(name && { name }),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">My patients</h1>
      <Form action="/patients" className="flex max-w-md items-end gap-3">
        <div className="grow">
          <Field label="Name" name="name" type="search" defaultValue={name} />
        </div>
        <Button type="submit">Search</Button>
      </Form>

      {patients.length === 0 && <p>No patient found.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {patients.map((patient) => (
          <li key={patient.id}>
            <Link
              href={`/patients/${patient.id}`}
              className="block h-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-600"
            >
              <span className="font-medium">{patientName(patient)}</span>
              <span className="block text-sm text-slate-600">
                {patient.birthDate && `Born ${formatDay(patient.birthDate)}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > patients.length && (
        <p className="text-sm text-slate-600">
          Showing {patients.length} of {total}. Search by name to find the
          others.
        </p>
      )}
    </div>
  );
}
