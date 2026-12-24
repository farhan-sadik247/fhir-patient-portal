import type { Practitioner } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { Button, Field } from '@/components/form';
import { api, apiOrNotFound } from '@/lib/api';
import { addDays, formatDayWithName, isDay, today } from '@/lib/dates';
import { doctorName } from '@/lib/fhir';
import type { Slots } from '@/lib/types';
import { requireRole } from '@/lib/user';
import { BookingForm } from './booking-form';

export const metadata: Metadata = { title: 'Book an appointment' };

export default async function DoctorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  await requireRole('patient');
  const id = encodeURIComponent((await params).id);
  const day = chosenDay([(await searchParams).date].flat()[0]);
  const doctor = await apiOrNotFound<Practitioner>(`/fhir/Practitioner/${id}`);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{doctorName(doctor)}</h1>
        <p className="text-slate-600">{doctor.qualification?.[0]?.code.text}</p>
      </div>
      {doctor.active === false ? (
        <p>This doctor doesn&apos;t take appointments at the moment.</p>
      ) : (
        <>
          {/* key: a new day also shows in the date field. */}
          <Form
            key={day}
            action={`/doctors/${id}`}
            className="flex flex-wrap items-end gap-3"
          >
            <Field
              label="Day"
              name="date"
              type="date"
              min={today()}
              defaultValue={day}
              required
            />
            <Button type="submit">Show times</Button>
          </Form>
          <FreeTimes doctorId={id} day={day} />
        </>
      )}
    </div>
  );
}

async function FreeTimes({ doctorId, day }: { doctorId: string; day: string }) {
  const { slots } = await api<Slots>(
    `/api/practitioners/${doctorId}/slots?date=${day}`,
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {/* Noon in UTC is the same day in Dhaka. */}
          {formatDayWithName(`${day}T12:00:00Z`)}
        </h2>
        <Link
          href={`/doctors/${doctorId}?date=${addDays(day, 1)}`}
          className="text-teal-700 underline"
        >
          Next day
        </Link>
      </div>
      {slots.length === 0 ? (
        <p>There are no free times on this day.</p>
      ) : (
        // key: another day starts with an empty form.
        <BookingForm key={day} doctorId={doctorId} slots={slots} />
      )}
    </section>
  );
}

/** Anyone can type anything in the URL. No real or a past day: today. */
function chosenDay(date?: string): string {
  return date && isDay(date) && date > today() ? date : today();
}
