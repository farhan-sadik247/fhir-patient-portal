'use client';

import { type ChangeEvent, useActionState } from 'react';
import { Button, ErrorList, Field } from '@/components/form';
import { uploadReport } from './actions';

const MAX_BYTES = 5 * 1024 * 1024; // the same limit as the API

/** Tell the user before sending 50 MB for nothing. */
function checkSize({ target }: ChangeEvent<HTMLInputElement>) {
  const isTooLarge = (target.files?.[0]?.size ?? 0) > MAX_BYTES;
  // The browser shows this text and doesn't submit the form.
  target.setCustomValidity(isTooLarge ? 'The file is larger than 5 MB.' : '');
  target.reportValidity();
}

export function UploadForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(uploadReport, {});

  return (
    <form action={action} className="space-y-4">
      <ErrorList errors={state.errors} />
      <Field
        label="Lab report"
        hint="A PDF with text, at most 5 MB. Photos and scans don't work yet."
        name="file"
        type="file"
        accept="application/pdf"
        onChange={checkSize}
        required
      />
      <Field
        label="When was the sample taken?"
        hint="We use this if the report has no clear date."
        name="sampleDate"
        type="date"
        max={today}
        defaultValue={state.sampleDate}
        required
      />
      <Button type="submit" disabled={pending}>
        {pending ? 'Uploading…' : 'Upload'}
      </Button>
    </form>
  );
}
