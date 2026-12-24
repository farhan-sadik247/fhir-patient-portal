'use client';

import { useActionState } from 'react';
import { Button, ErrorList, Field } from '@/components/form';
import { GenderField } from '@/components/gender-field';
import type { Profile } from '@/lib/profile';
import { saveProfile } from './actions';

export function ProfileForm({
  profile,
  today,
}: {
  profile: Profile;
  today: string;
}) {
  const [state, action, pending] = useActionState(saveProfile, {});
  // After an error: what was typed. Otherwise: what is saved.
  const values = state.values ?? profile;

  return (
    <form action={action} className="space-y-4">
      <ErrorList errors={state.errors} />
      <Field
        label="First name"
        name="given"
        autoComplete="given-name"
        maxLength={100}
        defaultValue={values.given}
        required
      />
      <Field
        label="Last name"
        name="family"
        autoComplete="family-name"
        maxLength={100}
        defaultValue={values.family}
        required
      />
      <Field
        label="Date of birth"
        name="birthDate"
        type="date"
        autoComplete="bday"
        max={today}
        defaultValue={values.birthDate}
        required
      />
      <GenderField value={values.gender} />
      <Field
        label="Phone (optional)"
        name="phone"
        type="tel"
        autoComplete="tel"
        maxLength={21}
        defaultValue={values.phone}
      />
      <Field
        label="Address (optional)"
        name="address"
        autoComplete="street-address"
        maxLength={200}
        defaultValue={values.address}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
        {/* Always there: a screen reader only reads changes inside it. */}
        <p role="status">{state.saved && !pending && 'Saved.'}</p>
      </div>
    </form>
  );
}
