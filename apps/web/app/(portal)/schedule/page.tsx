import type { Appointment, Encounter } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/action-button';
import {
  addDays,
  formatDay,
  formatDayWithName,
  formatTime,
  isDay,
  today,
} from '@/lib/dates';
import { idIn, patientIdOf, patientNames, searchFhir } from '@/lib/fhir';
import { requireRole } from '@/lib/user';
import { markMissed, startVisit } from '../visits/actions';

export const metadata: Metadata = { title: 'Schedule' };

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  await requireRole('practitioner');
  const date = [(await searchParams).date].flat()[0];
  const day = date && isDay(date) ? date : today();

  const [{ resources: appointments }, { resources: openVisits }] =
    await Promise.all([
      searchFhir<Appointment>('Appointment', {
        // The API means a UTC day. The clinic is open from 03:00 to 11:00 UTC,
        // so that is the same day.
        date: day,
        // Not the cancelled ones: that time is free again.
        status: 'booked,fulfilled,noshow',
        _count: '100',
      }),
      // Of any day: a visit that nobody finished must not get lost.
      searchFhir<Encounter>('Encounter', {
        status: 'in-progress',
        _count: '100',
      }),
    ]);
  const names = await patientNames([
    ...appointments.map(patientIdOf),
    ...openVisits.map(({ subject }) => idIn(subject?.reference, 'Patient')),
  ]);
  const nameOf = (id?: string) => names.get(id) ?? 'Unknown patient';
  const visitOf = ({ id }: Appointment) =>
    openVisits.find(
      (visit) => visit.appointment?.[0]?.reference === `Appointment/${id}`,
    );

  return (
    <div className="max-w-2xl space-y-8">
      {openVisits.length > 0 && (
        <section className="space-y-3 rounded-xl border border-teal-600 bg-teal-50 p-4">
          <h2 className="font-semibold">Open visits</h2>
          <ul className="space-y-2">
            {openVisits.map((visit) => {
              const start = visit.period?.start ?? '';
              return (
                <li key={visit.id}>
                  <Link
                    href={`/visits/${visit.id}`}
                    className="text-teal-800 underline"
                  >
                    {nameOf(idIn(visit.subject?.reference, 'Patient'))}
                  </Link>
                  , since {formatDay(start)}, {formatTime(start)}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">
          {/* Noon in UTC is the same day in Dhaka. */}
          {formatDayWithName(`${day}T12:00:00Z`)}
        </h1>
        <nav aria-label="Days" className="flex gap-4 text-teal-700">
          <Link
            href={`/schedule?date=${addDays(day, -1)}`}
            className="underline"
          >
            Day before
          </Link>
          <Link href="/schedule" className="underline">
            Today
          </Link>
          <Link
            href={`/schedule?date=${addDays(day, 1)}`}
            className="underline"
          >
            Next day
          </Link>
        </nav>
      </div>

      {appointments.length === 0 && <p>No appointments on this day.</p>}
      <ul className="space-y-3">
        {appointments.map((appointment) => (
          <li
            key={appointment.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div>
              <p className="font-medium">
                {formatTime(appointment.start ?? '')}{' '}
                <Link
                  href={`/patients/${patientIdOf(appointment)}`}
                  className="text-teal-700 underline"
                >
                  {nameOf(patientIdOf(appointment))}
                </Link>
              </p>
              <p className="text-sm text-slate-600">
                {appointment.description}
              </p>
            </div>
            <NextStep
              appointment={appointment}
              visit={visitOf(appointment)}
              canStart={day <= today()}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the doctor can do with an appointment now. */
function NextStep({
  appointment: { id = '', status, start = '' },
  visit,
  canStart,
}: {
  appointment: Appointment;
  visit?: Encounter;
  canStart: boolean;
}) {
  if (visit) {
    return (
      <Link href={`/visits/${visit.id}`} className="text-teal-700 underline">
        Continue the visit
      </Link>
    );
  }
  if (status !== 'booked' || !canStart) {
    const labels: Record<string, string> = {
      booked: 'Booked',
      fulfilled: 'Completed',
      noshow: 'Did not come',
    };
    return (
      <span className="text-sm text-slate-600">{labels[status] ?? status}</span>
    );
  }
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ActionButton action={startVisit.bind(null, id)}>
        Start the visit
      </ActionButton>
      {new Date(start) < new Date() && (
        <ActionButton
          action={markMissed.bind(null, id)}
          question="Did this patient not come?"
          tone="quiet"
        >
          Did not come
        </ActionButton>
      )}
    </div>
  );
}
