import { isFhirPath } from './fhir-path.js';

describe('isFhirPath', () => {
  it.each(['/fhir', '/fhir/', '/fhir/Patient', '/fhir/Patient/abc'])(
    'is true for %s',
    (path) => {
      expect(isFhirPath(path)).toBe(true);
    },
  );

  it.each(['/', '/api/health', '/fhirfoo', '/api/fhir/Patient'])(
    'is false for %s',
    (path) => {
      expect(isFhirPath(path)).toBe(false);
    },
  );
});
