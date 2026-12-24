import { SelectField } from './form';

/** The four codes that FHIR has for gender. */
export function GenderField({ value = '' }: { value?: string }) {
  return (
    // key: React resets a form after its action, and a select then forgets
    // a new defaultValue. Another key makes a fresh select.
    <SelectField
      key={value}
      label="Gender"
      name="gender"
      defaultValue={value}
      required
    >
      <option value="" disabled>
        Choose…
      </option>
      <option value="female">Female</option>
      <option value="male">Male</option>
      <option value="other">Other</option>
      <option value="unknown">Prefer not to say</option>
    </SelectField>
  );
}
