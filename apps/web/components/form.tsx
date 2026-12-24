import type { ComponentProps } from 'react';

const INPUT =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-teal-600';

/** A label with its input. The label is around it, so a click focuses it. */
export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<'input'>) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input className={INPUT} {...input} />
      {hint && <span className="block text-sm text-slate-600">{hint}</span>}
    </label>
  );
}

export function SelectField({
  label,
  children,
  ...select
}: { label: string } & ComponentProps<'select'>) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <select className={INPUT} {...select}>
        {children}
      </select>
    </label>
  );
}

export function Button({
  className = '',
  ...button
}: ComponentProps<'button'>) {
  return (
    <button
      className={
        'rounded-lg bg-teal-700 px-4 py-2 font-medium text-white ' +
        'hover:bg-teal-800 focus-visible:outline-2 ' +
        'focus-visible:outline-offset-2 focus-visible:outline-teal-700 ' +
        `disabled:cursor-not-allowed disabled:opacity-60 ${className}`
      }
      {...button}
    />
  );
}

/** role="alert": a screen reader says it as soon as it appears. */
export function ErrorList({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <ul
      role="alert"
      className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
    >
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}
