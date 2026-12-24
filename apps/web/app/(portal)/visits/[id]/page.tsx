import type {
  Encounter,
  MedicationRequest,
  Observation,
} from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/action-button';
import { PrescriptionList } from '@/components/prescription-list';
import { apiOrNotFound } from '@/lib/api';
import { formatDayWithName, formatTime, today } from '@/lib/dates';
import { idIn, patientNames, searchFhir } from '@/lib/fhir';
import { resultText, testName } from '@/lib/results';
import { requireRole } from '@/lib/user';
import { finishVisit } from '../actions';
import { PrescriptionForm } from './prescription-form';
import { ResultForm } from './result-form';

export const metadata: Metadata = { title: 'Visit' };

export default async function VisitPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole('practitioner');
  const id = encodeURIComponent((await params).id);
  const visit = await apiOrNotFound<Encounter>(`/fhir/Encounter/${id}`);
  const patientId = idIn(visit.subject?.reference, 'Patient') ?? '';
  const { start = '', end } = visit.period ?? {};
  // The API can't search by visit, so take the newest of this patient.
  const search = { patient: patientId, _count: '100' };
  const [names, allPrescriptions, allResults] = await Promise.all([
    patientNames([patientId]),
    searchFhir<MedicationRequest>('MedicationRequest', search),
    searchFhir<Observation>('Observation', { ...search, status: 'final' }),
  ]);
  const ofThisVisit = (record: MedicationRequest | Observation) =>
    record.encounter?.reference === `Encounter/${visit.id}`;
  const prescriptions = allPrescriptions.resources.filter(ofThisVisit);
  const results = allResults.resources.filter(ofThisVisit);
  const isOpen = visit.status === 'in-progress';

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">
          Visit:{' '}
          <Link
            href={`/patients/${patientId}`}
            className="text-teal-700 underline"
          >
            {names.get(patientId) ?? 'Unknown patient'}
          </Link>
        </h1>
        <p className="text-slate-600">
          {start && `${formatDayWithName(start)}, ${formatTime(start)}`}
          {end && `–${formatTime(end)}`}
          {visit.reasonCode?.[0]?.text && ` · ${visit.reasonCode[0].text}`}
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Results of this visit</h2>
        {results.length === 0 && <p>None.</p>}
        <ul className="space-y-1">
          {results.map((result) => (
            <li key={result.id}>
              {testName(result)}: <strong>{resultText(result)}</strong>
            </li>
          ))}
        </ul>
        {isOpen && <ResultForm visitId={id} today={today()} />}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Prescriptions of this visit</h2>
        {prescriptions.length === 0 && <p>None.</p>}
        <PrescriptionList requests={prescriptions} />
        {isOpen && <PrescriptionForm visitId={id} today={today()} />}
      </section>

      {isOpen ? (
        <ActionButton
          action={finishVisit.bind(null, id)}
          question="Finish this visit? It can't be opened again."
        >
          Finish the visit
        </ActionButton>
      ) : (
        <p>This visit is over. Nothing can be added any more.</p>
      )}
    </div>
  );
}
