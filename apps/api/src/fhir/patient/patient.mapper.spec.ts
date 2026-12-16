import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { Patient as PatientRow } from '../../generated/prisma/client.js';
import { toFhirPatient, toPatientData } from './patient.mapper.js';

/** A row as Prisma would return it. Override fields per test. */
function makeRow(overrides: Partial<PatientRow> = {}): PatientRow {
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    versionId: 2,
    lastUpdated: new Date('2026-12-16T10:00:00Z'),
    resource: {
      resourceType: 'Patient',
      name: [{ family: 'Hossain', given: ['Rahim'] }],
      birthDate: '1990-05-20',
    },
    family: 'Hossain',
    given: 'Rahim',
    birthDate: new Date('1990-05-20T00:00:00Z'),
    gender: null,
    active: true,
    ...overrides,
  };
}

describe('toFhirPatient', () => {
  it('adds id and meta from the row columns to the stored JSON', () => {
    const patient = toFhirPatient(makeRow());

    expect(patient).toEqual({
      resourceType: 'Patient',
      id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      meta: { versionId: '2', lastUpdated: '2026-12-16T10:00:00.000Z' },
      name: [{ family: 'Hossain', given: ['Rahim'] }],
      birthDate: '1990-05-20',
    });
  });

  it('takes birthDate from the JSON, not from the date column', () => {
    // Partial date: the column holds 1990-01-01, but FHIR must still say "1990".
    const row = makeRow({
      resource: { resourceType: 'Patient', birthDate: '1990' },
      birthDate: new Date('1990-01-01T00:00:00Z'),
    });

    expect(toFhirPatient(row).birthDate).toBe('1990');
  });

  it('lets the columns win if the JSON somehow holds an id or meta', () => {
    const row = makeRow({
      resource: {
        resourceType: 'Patient',
        id: 'stale',
        meta: { versionId: '99' },
      },
    });

    const patient = toFhirPatient(row);

    expect(patient.id).toBe('7c9e6679-7425-40de-944b-e07fc1f90ae7');
    expect(patient.meta?.versionId).toBe('2');
  });
});

describe('toPatientData', () => {
  it('copies the search columns out of a full Patient', () => {
    const data = toPatientData({
      resourceType: 'Patient',
      name: [{ family: 'Hossain', given: ['Rahim', 'Uddin'] }],
      birthDate: '1990-05-20',
      gender: 'male',
      active: false,
    });

    expect(data).toMatchObject({
      family: 'Hossain',
      given: 'Rahim Uddin',
      birthDate: new Date('1990-05-20T00:00:00Z'),
      gender: 'male',
      active: false,
    });
  });

  it('removes a client-sent id and meta from the stored JSON', () => {
    const input: FhirPatient = {
      resourceType: 'Patient',
      id: 'client-chose-this',
      meta: { versionId: '42' },
      gender: 'female',
    };

    const data = toPatientData(input);

    expect(data.resource).toEqual({
      resourceType: 'Patient',
      gender: 'female',
    });
  });

  it('does not change the object it was given', () => {
    const input: FhirPatient = { resourceType: 'Patient', id: 'abc', meta: {} };

    toPatientData(input);

    expect(input).toEqual({ resourceType: 'Patient', id: 'abc', meta: {} });
  });

  it('joins all names, so a search can match any of them', () => {
    const data = toPatientData({
      resourceType: 'Patient',
      name: [
        { use: 'official', family: 'Hossain', given: ['Rahim'] },
        { use: 'maiden', family: 'Khan', given: ['Rahima', 'Begum'] },
      ],
    });

    expect(data.family).toBe('Hossain Khan');
    expect(data.given).toBe('Rahim Rahima Begum');
  });

  it('skips names without a family or given part', () => {
    const data = toPatientData({
      resourceType: 'Patient',
      name: [{ text: 'Rahim' }, { family: 'Hossain' }, { given: ['', '  '] }],
    });

    expect(data.family).toBe('Hossain');
    expect(data.given).toBeNull();
  });

  it('uses null and the active default when fields are missing', () => {
    const data = toPatientData({ resourceType: 'Patient' });

    expect(data).toEqual({
      resource: { resourceType: 'Patient' },
      family: null,
      given: null,
      birthDate: null,
      gender: null,
      active: true,
    });
  });

  it.each([
    ['1990', '1990-01-01T00:00:00.000Z'],
    ['1990-05', '1990-05-01T00:00:00.000Z'],
    ['1990-05-20', '1990-05-20T00:00:00.000Z'],
  ])(
    'stores the partial date %s as the start of that period (UTC)',
    (input, expected) => {
      const data = toPatientData({ resourceType: 'Patient', birthDate: input });

      expect(data.birthDate?.toISOString()).toBe(expected);
    },
  );

  it('stores null for a birthDate it cannot read', () => {
    const data = toPatientData({
      resourceType: 'Patient',
      birthDate: 'not-a-date',
    });

    expect(data.birthDate).toBeNull();
  });
});
