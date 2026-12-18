import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import type { Practitioner as PractitionerRow } from '../../generated/prisma/client.js';
import {
  toFhirPractitioner,
  toPractitionerData,
} from './practitioner.mapper.js';

const ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const doctor: FhirPractitioner = {
  resourceType: 'Practitioner',
  name: [{ family: 'Karim', given: ['Nusrat'], prefix: ['Dr.'] }],
  qualification: [{ code: { text: 'MBBS, FCPS (Medicine)' } }],
};

describe('toPractitionerData', () => {
  it('copies the search columns and keeps the whole body as resource', () => {
    expect(toPractitionerData(doctor)).toEqual({
      resource: doctor,
      family: 'Karim',
      given: 'Nusrat',
      active: true, // not sent → active
    });
  });

  it('joins all names into one column', () => {
    const data = toPractitionerData({
      ...doctor,
      name: [
        { family: 'Karim', given: ['Nusrat', 'Jahan'] },
        { use: 'maiden', family: 'Khan' },
      ],
    });

    expect(data.family).toBe('Karim Khan');
    expect(data.given).toBe('Nusrat Jahan');
  });

  it('keeps an explicit active: false', () => {
    expect(toPractitionerData({ ...doctor, active: false }).active).toBe(false);
  });

  it('drops id and meta, without changing the input', () => {
    const input = { ...doctor, id: 'client-id', meta: { versionId: '99' } };

    const { resource } = toPractitionerData(input);

    expect(resource).toEqual(doctor);
    expect(input.id).toBe('client-id');
  });
});

describe('toFhirPractitioner', () => {
  const row: PractitionerRow = {
    id: ID,
    versionId: 3,
    lastUpdated: new Date('2026-12-18T10:00:00Z'),
    resource: {
      ...doctor,
      id: 'stale-id',
    } as unknown as PractitionerRow['resource'],
    family: 'Karim',
    given: 'Nusrat',
    active: true,
  };

  it('returns the JSON with id and meta from the columns', () => {
    const result = toFhirPractitioner(row);

    expect(result).toMatchObject(doctor);
    expect(result.id).toBe(ID); // the column wins over the JSON
    expect(result.meta).toEqual({
      versionId: '3',
      lastUpdated: '2026-12-18T10:00:00.000Z',
    });
  });

  it('does not leak the search columns into the FHIR JSON', () => {
    const result = toFhirPractitioner(row);

    expect(result).not.toHaveProperty('family');
    expect(result).not.toHaveProperty('given');
  });
});
