import type { Patient } from '@medplum/fhirtypes';
import { buildBundle } from './bundle.js';

const patient: Patient = {
  resourceType: 'Patient',
  id: '7b1c2d3e-0000-4000-8000-000000000001',
  name: [{ family: 'Hossain', given: ['Rahim'] }],
};

const options = {
  baseUrl: 'http://localhost:3001/fhir',
  total: 1,
  selfUrl: 'http://localhost:3001/fhir/Patient?name=rahim',
};

describe('buildBundle', () => {
  it('builds a searchset Bundle with total, self link and one entry per resource', () => {
    const bundle = buildBundle([patient], options);

    expect(bundle).toEqual({
      resourceType: 'Bundle',
      type: 'searchset',
      total: 1,
      link: [{ relation: 'self', url: options.selfUrl }],
      entry: [
        {
          fullUrl: `http://localhost:3001/fhir/Patient/${patient.id}`,
          resource: patient,
          search: { mode: 'match' },
        },
      ],
    });
  });

  it('adds a next link when there is another page', () => {
    const nextUrl = 'http://localhost:3001/fhir/Patient?name=rahim&_offset=20';

    const bundle = buildBundle([patient], { ...options, total: 45, nextUrl });

    expect(bundle.link).toEqual([
      { relation: 'self', url: options.selfUrl },
      { relation: 'next', url: nextUrl },
    ]);
    // total counts all matches, not just this page.
    expect(bundle.total).toBe(45);
  });

  it('returns an empty entry list (and total 0) when nothing matched', () => {
    const bundle = buildBundle<Patient>([], { ...options, total: 0 });

    expect(bundle.entry).toEqual([]);
    expect(bundle.total).toBe(0);
  });

  it('accepts a baseUrl with a trailing slash', () => {
    const bundle = buildBundle([patient], {
      ...options,
      baseUrl: 'http://localhost:3001/fhir/',
    });

    expect(bundle.entry?.[0].fullUrl).toBe(
      `http://localhost:3001/fhir/Patient/${patient.id}`,
    );
  });

  it('throws if a resource has no id (that would be a bug in a mapper)', () => {
    const noId: Patient = { resourceType: 'Patient' };

    expect(() => buildBundle([noId], options)).toThrow('without an id');
  });
});
