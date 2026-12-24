import type { Appointment } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ActionButton } from '@/components/action-button';
import { addDays, formatDayWithName, formatTime, today } from '@/lib/dates';
import { doctorIdOf, doctorNames, searchFhir } from '@/lib/fhir';
import { requireRole } from '@/lib/user';
import { cancelAppointment } from './actions';

export const metadata: Metadata = { title: 'My appointments' };

const STATUS_LABELS: Record<string, string> = {
  booked: 'Booked',
  fulfilled: 'Completed',
  cancelled: 'Cancelled',
  noshow: 'Missed',
};

export default async function AppointmentsPage() {
  await requireRole('patient');
  // Two searches, because the API sorts by the earliest first: with one, a
  // long history could push the coming ones to a second page.
  const [booked, lastYear] = await Promise.all([
    searchFhir<Appointment>('Appointment', {
      status: 'booked',
      date: `ge${today()}`,
      _count: '100',
    }),
    searchFhir<Appointment>('Appointment', {
      date: `ge${addDays(today(), -365)}`,
      _count: '100',
    }),
  ]);
  const now = new Date();
  // Once it has started, it can't be cancelled any more.
  const coming = booked.resources.filter((a) => new Date(a.start ?? 0) > now);
  const comingIds = new Set(coming.map(({ id }) => id));
  const others = lastYear.resources
    .filter(({ id }) => !comingIds.has(id))
    .reverse();
  const names = await doctorNames([...coming, ...others].map(doctorIdOf));
  const nameFor = (a: Appointment) =>
    names.get(doctorIdOf(a)) ?? 'Unknown doctor';

  return (
    <div className="max-w-2xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My appointments</h1>
        <Link href="/doctors" className="text-teal-700 underline">
          Book a new one
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Coming up</h2>
        {coming.length === 0 && <p>You have no coming appointments.</p>}
        <ul className="space-y-3">
          {coming.map((appointment) => (
            <AppointmentCard
              key={appointment.id}
              appointment={appointment}
              doctor={nameFor(appointment)}
            >
              <ActionButton
                action={cancelAppointment.bind(null, appointment.id ?? '')}
                question="Do you want to cancel this appointment?"
                tone="danger"
              >
                Cancel
              </ActionButton>
            </AppointmentCard>
          ))}
        </ul>
      </section>

      {others.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Past and cancelled (last 12 months)</h2>
          <ul className="space-y-3">
            {others.map((appointment) => (
              <AppointmentCard
                key={appointment.id}
                appointment={appointment}
                doctor={nameFor(appointment)}
              >
                <span className="text-sm text-slate-600">
                  {STATUS_LABELS[appointment.status] ?? appointment.status}
                </span>
              </AppointmentCard>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** `children`: what is on the right, a button or a status. */
function AppointmentCard({
  appointment: { start = '', end = '', description },
  doctor,
  children,
}: {
  appointment: Appointment;
  doctor: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <p className="font-medium">
          {formatDayWithName(start)}, {formatTime(start)}–{formatTime(end)}
        </p>
        <p>{doctor}</p>
        {description && <p className="text-sm text-slate-600">{description}</p>}
      </div>
      {children}
    </li>
  );
}
