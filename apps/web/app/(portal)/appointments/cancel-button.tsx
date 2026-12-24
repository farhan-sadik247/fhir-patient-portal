'use client';

import { useState, useTransition } from 'react';
import { ErrorList } from '@/components/form';
import { cancelAppointment } from './actions';

export function CancelButton({ appointmentId }: { appointmentId: string }) {
  const [errors, setErrors] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  function cancel() {
    if (!window.confirm('Do you want to cancel this appointment?')) return;
    startTransition(async () => {
      setErrors(await cancelAppointment(appointmentId));
    });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={cancel}
        disabled={pending}
        className="rounded-lg border border-red-300 px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
      >
        {pending ? 'Cancelling…' : 'Cancel'}
      </button>
      <ErrorList errors={errors} />
    </div>
  );
}
