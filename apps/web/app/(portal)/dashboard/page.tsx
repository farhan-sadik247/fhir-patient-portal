import type { Appointment, Patient } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { formatDayWithName, formatTime, today } from '@/lib/dates';
import { doctorIdOf, doctorNames, searchFhir } from '@/lib/fhir';
import type { UploadSummary } from '@/lib/types';
import { requireUser } from '@/lib/user';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === 'patient' && user.patientId) {
    return <PatientDashboard patientId={user.patientId} />;
  }
  // A doctor starts the day with the schedule.
  if (user.role === 'practitioner') {
    redirect('/schedule');
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p>There is nothing here for your role ({user.role}) yet.</p>
    </div>
  );
}

/** What needs your attention. Everything else is in the menu. */
async function PatientDashboard({ patientId }: { patientId: string }) {
  // They don't need each other, so ask all three at the same time.
  const [patient, appointments, uploads] = await Promise.all([
    api<Patient>(`/fhir/Patient/${patientId}`),
    searchFhir<Appointment>('Appointment', {
      status: 'booked',
      date: `ge${today()}`,
      _count: '100',
    }),
    api<UploadSummary[]>('/api/uploads'),
  ]);
  const now = new Date();
  // The earliest comes first; skip what has already started today.
  const next = appointments.resources.find((a) => new Date(a.start ?? 0) > now);
  const toCheck = uploads.filter(({ status }) => status === 'needs_review');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">
        Hello {patient.name?.[0]?.given?.[0] ?? ''}
      </h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Next appointment">
          {next ? (
            <NextAppointment appointment={next} />
          ) : (
            <>
              <p>Nothing planned.</p>
              <CardLink href="/doctors">Find a doctor</CardLink>
            </>
          )}
        </Card>
        <Card title="Lab reports">
          {toCheck.length > 0 ? (
            <>
              <p>{toCheck.length} report(s) wait for your check.</p>
              <CardLink href={`/uploads/${toCheck[0].id}`}>
                Check the results
              </CardLink>
            </>
          ) : (
            <>
              <p>Nothing to check.</p>
              <CardLink href="/uploads">Upload a report</CardLink>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

async function NextAppointment({ appointment }: { appointment: Appointment }) {
  const doctorId = doctorIdOf(appointment);
  const names = await doctorNames([doctorId]);
  const start = appointment.start ?? '';

  return (
    <>
      <p className="font-medium">
        {formatDayWithName(start)}, {formatTime(start)}
      </p>
      <p>{names.get(doctorId) ?? 'Unknown doctor'}</p>
      <CardLink href="/appointments">All appointments</CardLink>
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-medium text-slate-600">{title}</h2>
      {children}
    </section>
  );
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-block text-teal-700 underline">
      {children}
    </Link>
  );
}
