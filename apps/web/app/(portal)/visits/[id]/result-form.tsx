'use client';

import { useState } from 'react';
import { Field, SelectField } from '@/components/form';
import { TESTS } from '@/lib/records';
import { BLOOD_PRESSURE } from '@/lib/results';
import { addResult } from '../actions';
import { RecordForm } from './record-form';

export function ResultForm({
  visitId,
  today,
}: {
  visitId: string;
  today: string;
}) {
  return (
    <RecordForm action={addResult.bind(null, visitId)} label="Add result">
      <ResultFields today={today} />
    </RecordForm>
  );
}

/** Its own component, so that its state is new for every result. */
function ResultFields({ today }: { today: string }) {
  const [code, setCode] = useState(BLOOD_PRESSURE);
  const test = TESTS.find((known) => known.code === code);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Test"
          name="test"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        >
          {TESTS.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <Field
          label="Measured on"
          name="day"
          type="date"
          max={today}
          defaultValue={today}
          required
        />
      </div>
      {/* key: a number typed for one test must not stay for another. */}
      <div key={code} className="grid gap-4 sm:grid-cols-3">
        {code === BLOOD_PRESSURE ? (
          <>
            <NumberField label="Upper value (mmHg)" name="systolic" required />
            <NumberField label="Lower value (mmHg)" name="diastolic" required />
          </>
        ) : (
          <NumberField label={`Value (${test?.unit})`} name="value" required />
        )}
        {test?.category === 'laboratory' && (
          <>
            <NumberField label="Normal from (optional)" name="low" />
            <NumberField label="Normal to (optional)" name="high" />
          </>
        )}
      </div>
    </>
  );
}

function NumberField(props: {
  label: string;
  name: string;
  required?: boolean;
}) {
  return <Field type="number" min="0" step="any" {...props} />;
}
