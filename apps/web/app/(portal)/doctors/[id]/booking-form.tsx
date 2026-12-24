'use client';

import { useActionState } from 'react';
import { Button, ErrorList, Field } from '@/components/form';
import { formatTime } from '@/lib/dates';
import type { Slots } from '@/lib/types';
import { bookAppointment } from '../../appointments/actions';

/** Times are radio buttons: one choice, and arrow keys work by themselves. */
export function BookingForm({
  doctorId,
  slots,
}: {
  doctorId: string;
  slots: Slots['slots'];
}) {
  // bind: the action gets the doctor's id as its first argument.
  const [state, action, pending] = useActionState(
    bookAppointment.bind(null, doctorId),
    {},
  );

  return (
    <form action={action} className="space-y-4">
      <ErrorList errors={state.errors} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          Choose a time (Dhaka time)
        </legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {slots.map(({ start, end }) => (
            <label
              key={start}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white py-2 text-center has-checked:border-teal-700 has-checked:bg-teal-700 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal-700"
            >
              <input
                type="radio"
                name="slot"
                value={`${start}/${end}`}
                className="sr-only"
                required
              />
              {formatTime(start)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label="Reason (optional)"
        hint="Your doctor can read this."
        name="reason"
        maxLength={200}
        defaultValue={state.reason}
      />
      <Button type="submit" disabled={pending}>
        {pending ? 'Booking…' : 'Book appointment'}
      </Button>
    </form>
  );
}
