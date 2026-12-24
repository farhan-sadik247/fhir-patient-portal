import type {
  Encounter,
  MedicationRequest,
  Observation,
  Patient,
} from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActionButton } from '@/components/action-button';
import { LatestResults } from '@/components/latest-results';
import { PrescriptionList } from '@/components/prescription-list';
import { apiOrNotFound } from '@/lib/api';
import { ageOn, formatDay, today } from '@/lib/dates';
import { patientName, searchFhir } from '@/lib/fhir';
import { isCurrent } from '@/lib/prescriptions';
import { toProfile } from '@/lib/profile';
import { requireRole } from '@/lib/user';
import { startWalkIn } from '../../visits/actions';

export const metadata: Metadata = { title: 'Patient' };

const VISIT_LABELS: Record<string, string> = {
  planned: 'Planned',
  'in-progress': 'Open',
  finished: 'Finished',
  cancelled: 'Cancelled',
};

export default async function PatientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole('practitioner');
  const id = encodeURIComponent((await params).id);
  // First alone: a wrong id is a "not found" page, not an error.
  const patient = await apiOrNotFound<Patient>(`/fhir/Patient/${id}`);
  const search = { patient: id, _count: '100' };
  const [visits, prescriptions, results] = await Promise.all([
    searchFhir<Encounter>('Encounter', search),
    searchFhir<MedicationRequest>('MedicationRequest', search),
    searchFhir<Observation>('Observation', { ...search, status: 'final' }),
  ]);
  const current = prescriptions.resources.filter(isCurrent);

  return (
    <div className="max-w-2xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{patientName(patient)}</h1>
          <p className="text-slate-600">{aboutText(patient)}</p>
        </div>
        <ActionButton action={startWalkIn.bind(null, id)} tone="quiet">
          Start a visit without appointment
        </ActionButton>
      </div>

      <Section
        title="Current prescriptions"
        empty={current.length === 0 && 'No current prescriptions.'}
      >
        <PrescriptionList requests={current} />
      </Section>
      <Section
        title="Latest results"
        empty={results.total === 0 && 'No results.'}
      >
        <LatestResults
          results={results.resources}
          historyPath={`/patients/${id}/results`}
        />
      </Section>
      {/* The API gives a doctor only their own visits. */}
      <Section
        title="Visits with you"
        empty={visits.total === 0 && 'No visits yet.'}
      >
        <ul className="space-y-2">
          {visits.resources.map(
            ({ id: visitId, period, status, reasonCode }) => (
              <li key={visitId}>
                <Link
                  href={`/visits/${visitId}`}
                  className="text-teal-700 underline"
                >
                  {period?.start ? formatDay(period.start) : 'No date'}
                </Link>
                {` · ${VISIT_LABELS[status] ?? status}`}
                {reasonCode?.[0]?.text && ` · ${reasonCode[0].text}`}
              </li>
            ),
          )}
        </ul>
      </Section>
    </div>
  );
}

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  /** Shown instead of the content. */
  empty: string | false;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{title}</h2>
      {empty ? <p>{empty}</p> : children}
    </section>
  );
}

/** '36 years · male · +880 1700 000000' */
function aboutText(patient: Patient): string {
  const { birthDate, gender, phone } = toProfile(patient);
  return [birthDate && `${ageOn(birthDate, today())} years`, gender, phone]
    .filter(Boolean)
    .join(' · ');
}
