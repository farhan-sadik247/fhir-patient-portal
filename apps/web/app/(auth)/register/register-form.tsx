'use client';

import { useActionState } from 'react';
import { Button, ErrorList, Field } from '@/components/form';
import { GenderField } from '@/components/gender-field';
import { register } from '../actions';

export function RegisterForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(register, {});
  const values = state.values;

  return (
    <form action={action} className="space-y-4">
      <ErrorList errors={state.errors} />
      <Field
        label="First name"
        name="given"
        autoComplete="given-name"
        defaultValue={values?.given}
        required
      />
      <Field
        label="Last name"
        name="family"
        autoComplete="family-name"
        defaultValue={values?.family}
        required
      />
      <Field
        label="Date of birth"
        name="birthDate"
        type="date"
        autoComplete="bday"
        max={today}
        defaultValue={values?.birthDate}
        required
      />
      <GenderField value={values?.gender} />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        defaultValue={values?.email}
        required
      />
      <Field
        label="Password"
        hint="At least 12 characters. A short sentence works well."
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        required
      />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'Creating your account…' : 'Create account'}
      </Button>
    </form>
  );
}
