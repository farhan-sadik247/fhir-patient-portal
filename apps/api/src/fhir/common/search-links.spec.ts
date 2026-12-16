import { buildSearchLinks } from './search-links.js';

const base = {
  baseUrl: 'https://api.example/fhir/',
  resourceType: 'Patient',
  applied: [] as [string, string][],
};

describe('buildSearchLinks', () => {
  it('self repeats the applied params plus the real paging values', () => {
    const links = buildSearchLinks({
      ...base,
      applied: [
        ['family:exact', 'Van Der Berg'],
        ['birthdate', 'ge1990'],
        ['birthdate', 'lt2000'],
      ],
      count: 10,
      offset: 0,
      total: 3,
    });

    expect(links.selfUrl).toBe(
      'https://api.example/fhir/Patient?family%3Aexact=Van+Der+Berg' +
        '&birthdate=ge1990&birthdate=lt2000&_count=10&_offset=0',
    );
  });

  it('adds next when there are more results', () => {
    const links = buildSearchLinks({
      ...base,
      count: 10,
      offset: 20,
      total: 31,
    });

    expect(links.nextUrl).toBe(
      'https://api.example/fhir/Patient?_count=10&_offset=30',
    );
  });

  it.each([
    ['on the last page', { count: 10, offset: 20, total: 30 }],
    ['past the end', { count: 10, offset: 50, total: 30 }],
    ['for _count=0 (total only)', { count: 0, offset: 0, total: 30 }],
  ])('no next %s', (_label, paging) => {
    expect(buildSearchLinks({ ...base, ...paging }).nextUrl).toBeUndefined();
  });
});
