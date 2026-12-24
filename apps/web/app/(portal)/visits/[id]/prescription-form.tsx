'use client';

import { useState } from 'react';
import { Field, SelectField } from '@/components/form';
import { HOW_OFTEN, UNITS } from '@/lib/records';
import { addPrescription } from '../actions';
import { RecordForm } from './record-form';

export function PrescriptionForm({
  visitId,
  today,
}: {
  visitId: string;
  today: string;
}) {
  return (
    <RecordForm
      action={addPrescription.bind(null, visitId)}
      label="Add prescription"
    >
      <PrescriptionFields today={today} />
    </RecordForm>
  );
}

/** Its own component, so that its state is new for every prescription. */
function PrescriptionFields({ today }: { today: string }) {
  const [often, setOften] = useState('');
  const times = HOW_OFTEN.find(({ id }) => id === often)?.times ?? [];

  return (
    <>
      <Field
        label="Medicine"
        hint="Name, strength and form, e.g. Paracetamol 500 mg tablet"
        name="medicine"
        maxLength={200}
        required
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Amount"
          name="amount"
          type="number"
          min="0"
          step="any"
          defaultValue="1"
          required
        />
        <SelectField label="Unit" name="unit">
          {UNITS.map((unit) => (
            <option key={unit}>{unit}</option>
          ))}
        </SelectField>
        <SelectField
          label="How often"
          name="often"
          value={often}
          onChange={(event) => setOften(event.target.value)}
          required
        >
          <option value="" disabled>
            Choose…
          </option>
          {HOW_OFTEN.map(({ id, text }) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </SelectField>
      </div>
      {times.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label="First day"
              name="start"
              type="date"
              min={today}
              defaultValue={today}
              required
            />
            <Field
              label="Number of days"
              name="days"
              type="number"
              min="1"
              max="366"
              required
            />
          </div>
          <p className="text-sm text-slate-600">
            The patient gets reminders at {times.join(', ')}.
          </p>
        </>
      )}
    </>
  );
}
