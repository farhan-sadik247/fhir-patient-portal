import type { MedicationRequest } from '@medplum/fhirtypes';
import { formatDay } from '@/lib/dates';
import { doctorNames, idIn } from '@/lib/fhir';

/** The prescriptions with the names of the doctors who wrote them. */
export async function PrescriptionList({
  requests,
}: {
  requests: MedicationRequest[];
}) {
  const names = await doctorNames(requests.map(requesterIdOf));

  return (
    <ul className="space-y-3">
      {requests.map((request) => (
        <PrescriptionCard
          key={request.id}
          request={request}
          doctor={names.get(requesterIdOf(request)) ?? 'Unknown doctor'}
        />
      ))}
    </ul>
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
        {request.status === 'stopped' && ' (stopped by the doctor)'}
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

function requesterIdOf({ requester }: MedicationRequest): string | undefined {
  return idIn(requester?.reference, 'Practitioner');
}
