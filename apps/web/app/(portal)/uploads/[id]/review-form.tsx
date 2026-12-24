'use client';

import type { Observation } from '@medplum/fhirtypes';
import { type FormEvent, useState, useTransition } from 'react';
import { Button, ErrorList } from '@/components/form';
import { confirmResults } from '../actions';
import { ResultDetails } from './result-details';

/**
 * Nothing is ticked at first: with everything ticked, most people would just
 * click the button, and nobody would really have checked.
 */
export function ReviewForm({
  uploadId,
  results,
}: {
  uploadId: string;
  results: Observation[];
}) {
  const [correct, setCorrect] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  function toggle(id: string) {
    setCorrect((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const left = results.length - correct.length;
    // This can't be undone, so ask once more.
    if (
      left > 0 &&
      !window.confirm(`${left} result(s) are not ticked and won't be used. OK?`)
    ) {
      return;
    }
    startTransition(async () => {
      setErrors(await confirmResults(uploadId, correct));
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p>
        Compare these results with your report. Tick the ones that are correct.
      </p>
      <ErrorList errors={errors} />
      <ul className="space-y-3">
        {results.map((result) => {
          const id = result.id ?? '';
          return (
            <li key={id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-4 has-checked:border-teal-600">
                <input
                  type="checkbox"
                  className="mt-1 size-5 accent-teal-700"
                  checked={correct.includes(id)}
                  onChange={() => toggle(id)}
                />
                <ResultDetails result={result} />
              </label>
            </li>
          );
        })}
      </ul>
      <Button type="submit" disabled={pending}>
        {pending
          ? 'Saving…'
          : `Confirm ${correct.length} of ${results.length} results`}
      </Button>
    </form>
  );
}
