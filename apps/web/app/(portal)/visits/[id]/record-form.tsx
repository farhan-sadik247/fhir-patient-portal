'use client';

import { type FormEvent, type ReactNode, useState, useTransition } from 'react';
import { Button, ErrorList } from '@/components/form';

/**
 * A form that adds one record to the visit. After an error everything typed
 * stays; after saving it is empty again, ready for the next one.
 */
export function RecordForm({
  action,
  label,
  children,
}: {
  action: (form: FormData) => Promise<string[] | undefined>;
  label: string;
  children: ReactNode;
}) {
  const [errors, setErrors] = useState<string[]>();
  const [savedCount, setSavedCount] = useState(0);
  const [isSaved, setIsSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  // onSubmit, not action: with action, React empties the form after an error.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setIsSaved(false);
    startTransition(async () => {
      const problems = await action(form);
      setErrors(problems);
      if (!problems) {
        setIsSaved(true);
        setSavedCount((count) => count + 1);
      }
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <ErrorList errors={errors} />
      {/* key: another key makes new, empty fields. */}
      <form key={savedCount} onSubmit={submit} className="space-y-4">
        {children}
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : label}
        </Button>
      </form>
      <p role="status">{isSaved && 'Saved.'}</p>
    </div>
  );
}
