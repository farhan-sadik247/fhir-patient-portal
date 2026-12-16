import { BadRequestException } from '@nestjs/common';
import { parsePatientSearch } from './patient-search.js';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('parsePatientSearch', () => {
  it('no parameters → no filters, default paging', () => {
    expect(parsePatientSearch({})).toEqual({
      ids: [],
      names: [],
      families: [],
      givens: [],
      birthdates: [],
      genders: [],
      count: 20,
      offset: 0,
      applied: [],
    });
  });

  it('reads every supported parameter', () => {
    const search = parsePatientSearch({
      _id: ID,
      name: 'rah',
      'family:exact': 'Hossain',
      'given:contains': 'him',
      birthdate: ['ge1990', 'lt2000'],
      gender: 'male,other',
      _count: '5',
      _offset: '10',
    });

    expect(search).toMatchObject({
      ids: [[ID]],
      names: [[{ mode: 'start', value: 'rah' }]],
      families: [[{ mode: 'exact', value: 'Hossain' }]],
      givens: [[{ mode: 'contains', value: 'him' }]],
      birthdates: [
        [{ gte: new Date('1990-01-01T00:00:00Z') }],
        [{ lt: new Date('2000-01-01T00:00:00Z') }],
      ],
      genders: [['male', 'other']],
      count: 5,
      offset: 10,
    });
  });

  it('records applied parameters (for the self link), without paging', () => {
    const search = parsePatientSearch({
      'family:exact': 'Hossain',
      birthdate: ['ge1990', 'lt2000'],
      _count: '5',
    });

    expect(search.applied).toEqual([
      ['family:exact', 'Hossain'],
      ['birthdate', 'ge1990'],
      ['birthdate', 'lt2000'],
    ]);
  });

  it('ignores unknown parameters and leaves them out of applied', () => {
    const search = parsePatientSearch({
      telecom: '555',
      _sort: 'family',
      family: 'Khan',
    });

    expect(search.applied).toEqual([['family', 'Khan']]);
    expect(search.families).toEqual([[{ mode: 'start', value: 'Khan' }]]);
  });

  it.each([
    ['a bad gender', { gender: 'femal' }],
    ['a bad date', { birthdate: 'banana' }],
    ['a non-UUID _id', { _id: 'xyz' }],
    ['an unsupported modifier', { 'name:missing': 'true' }],
    ['a negative _count', { _count: '-1' }],
  ])('rejects %s with 400', (_label, query) => {
    expect(() => parsePatientSearch(query)).toThrow(BadRequestException);
  });
});
