import type { MedicationRequest } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import { formatDay, today } from '@/lib/dates';
import { doctorNames, idIn, searchFhir } from '@/lib/fhir';
import { requireRole } from '@/lib/user';

export const metadata: Metadata = { title: 'My prescriptions' };

export default async function PrescriptionsPage() {
  await requireRole('patient');
  const { resources } = await searchFhir<MedicationRequest>(
    'MedicationRequest',
    { _count: '100' },
  );
  const names = await doctorNames(resources.map(doctorIdOf));
  const current = resources.filter(isCurrent);
  const past = resources.filter((request) => !isCurrent(request));

  const list = (requests: MedicationRequest[]) => (
    <ul className="space-y-3">
      {requests.map((request) => (
        <PrescriptionCard
          key={request.id}
          request={request}
          doctor={names.get(doctorIdOf(request) ?? '') ?? 'Unknown doctor'}
        />
      ))}
    </ul>
  );

  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-2xl font-semibold">My prescriptions</h1>
      <section className="space-y-3">
        <h2 className="font-semibold">Current</h2>
        {current.length === 0 && <p>You have no current prescriptions.</p>}
        {list(current)}
      </section>
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Past</h2>
          {list(past)}
        </section>
      )}
    </div>
  );
}

function PrescriptionCard({
  request,
  doctor,
}: {
  request: MedicationRequest;
  doctor: string;
}) {
  const dosage = request.dosageInstruction?.[0];
  const repeat = dosage?.timing?.repeat;
  const { start, end } = repeat?.boundsPeriod ?? {};

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="font-medium">
        {request.medicationCodeableConcept?.text ?? 'Unknown medicine'}
        {request.status === 'stopped' && ' (stopped by your doctor)'}
      </p>
      {dosage?.text && <p>{dosage.text}</p>}
      {repeat?.timeOfDay && (
        <p>
          At {repeat.timeOfDay.map((time) => time.slice(0, 5)).join(', ')}
          {start && end && ` · ${formatDay(start)} to ${formatDay(end)}`}
        </p>
      )}
      <p className="text-sm text-slate-600">
        {doctor}
        {request.authoredOn && `, ${formatDay(request.authoredOn)}`}
      </p>
    </li>
  );
}

function doctorIdOf({ requester }: MedicationRequest): string | undefined {
  return idIn(requester?.reference, 'Practitioner');
}

/**
 * Nobody sets a prescription to "completed" when its last day is over, so the
 * status alone is not enough. YYYY-MM-DD can be compared as text.
 */
function isCurrent({ status, dosageInstruction }: MedicationRequest): boolean {
  const end = dosageInstruction?.[0]?.timing?.repeat?.boundsPeriod?.end;
  return status === 'active' && (!end || end >= today());
}
