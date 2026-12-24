import type { Practitioner } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { Button, Field } from '@/components/form';
import { doctorName, searchFhir } from '@/lib/fhir';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'Find a doctor' };

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[] }>;
}) {
  await requireRole('patient');
  // ?name=a&name=b gives a list; we use the first.
  const name = [(await searchParams).name].flat()[0]?.trim() ?? '';
  const { total, resources: doctors } = await searchFhir<Practitioner>(
    'Practitioner',
    { active: 'true', _count: '50', ...(name && { name }) },
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Find a doctor</h1>
      {/* A GET form: the search is in the URL, so back and reload work. */}
      <Form action="/doctors" className="flex max-w-md items-end gap-3">
        <div className="grow">
          <Field label="Name" name="name" type="search" defaultValue={name} />
        </div>
        <Button type="submit">Search</Button>
      </Form>

      {doctors.length === 0 && <p>No doctor found.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {doctors.map((doctor) => (
          <li key={doctor.id}>
            <Link
              href={`/doctors/${doctor.id}`}
              className="block h-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-600"
            >
              <span className="font-medium">{doctorName(doctor)}</span>
              <span className="block text-sm text-slate-600">
                {doctor.qualification?.[0]?.code.text}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > doctors.length && (
        <p className="text-sm text-slate-600">
          Showing {doctors.length} of {total}. Search by name to find the others.
        </p>
      )}
    </div>
  );
}
