import { parseReference } from './reference.js';

describe('parseReference', () => {
  it('splits "Type/id" into type and id', () => {
    expect(
      parseReference('Patient/7b1c2d3e-0000-4000-8000-000000000001'),
    ).toEqual({
      type: 'Patient',
      id: '7b1c2d3e-0000-4000-8000-000000000001',
    });
  });

  it('accepts the reference when it has the expected type', () => {
    expect(parseReference('Practitioner/abc', 'Practitioner')).toEqual({
      type: 'Practitioner',
      id: 'abc',
    });
  });

  it('returns undefined when the type is not the expected one', () => {
    expect(parseReference('Practitioner/abc', 'Patient')).toBeUndefined();
  });

  it.each([
    ['an empty string', ''],
    ['an id with no type', 'abc'],
    ['a type with no id', 'Patient/'],
    ['a lower-case type', 'patient/abc'],
    ['an extra path segment', 'Patient/abc/_history/2'],
    ['an absolute URL', 'http://other-server/fhir/Patient/abc'],
    ['a contained reference', '#med1'],
    ['an id with invalid characters', 'Patient/abc def'],
    ['an id longer than 64 characters', `Patient/${'a'.repeat(65)}`],
  ])('returns undefined for %s', (_label, reference) => {
    expect(parseReference(reference)).toBeUndefined();
  });
});
