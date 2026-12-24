'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { Button, ErrorList } from './form';

const TONES = {
  main: undefined, // the normal Button
  quiet: 'border-slate-300 text-slate-700 hover:bg-slate-100',
  danger: 'border-red-300 text-red-700 hover:bg-red-50',
};

/** A button that runs a Server Action and shows its errors. */
export function ActionButton({
  action,
  question,
  tone = 'main',
  children,
}: {
  /** Returns the errors, or nothing if it worked. */
  action: () => Promise<string[] | undefined>;
  /** Asked first, for what can't be undone. */
  question?: string;
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  const [errors, setErrors] = useState<string[]>();
  const [pending, startTransition] = useTransition();

  function run() {
    if (question && !window.confirm(question)) return;
    startTransition(async () => {
      setErrors(await action());
    });
  }

  return (
    <div className="space-y-2">
      {tone === 'main' ? (
        <Button type="button" onClick={run} disabled={pending}>
          {children}
        </Button>
      ) : (
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className={`rounded-lg border px-3 py-1 text-sm disabled:opacity-60 ${TONES[tone]}`}
        >
          {children}
        </button>
      )}
      <ErrorList errors={errors} />
    </div>
  );
}
