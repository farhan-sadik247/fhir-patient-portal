import { BadRequestException } from '@nestjs/common';
import { parsePractitionerSearch } from './practitioner-search.js';
import { buildPractitionerWhere } from './practitioner-where.js';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const insensitive = 'insensitive' as const;

describe('parsePractitionerSearch', () => {
  it('no parameters → no filters, default paging', () => {
    expect(parsePractitionerSearch({})).toEqual({
      ids: [],
      names: [],
      actives: [],
      count: 20,
      offset: 0,
      applied: [],
    });
  });

  it('reads every supported parameter', () => {
    const search = parsePractitionerSearch({
      _id: ID,
      'name:contains': 'kar',
      active: 'true',
      _count: '5',
      _offset: '10',
    });

    expect(search).toEqual({
      ids: [[ID]],
      names: [[{ mode: 'contains', value: 'kar' }]],
      actives: [[true]],
      count: 5,
      offset: 10,
      applied: [
        ['_id', ID],
        ['name:contains', 'kar'],
        ['active', 'true'],
      ],
    });
  });

  it('active=false is a filter, not "no filter"', () => {
    expect(parsePractitionerSearch({ active: 'false' }).actives).toEqual([
      [false],
    ]);
  });

  it('ignores parameters that only Patient has', () => {
    const search = parsePractitionerSearch({ gender: 'male', family: 'Khan' });
    expect(search.applied).toEqual([]);
  });

  it.each([
    ['active that is not a boolean', { active: 'yes' }],
    ['a modifier on active', { 'active:not': 'true' }],
    ['a non-UUID _id', { _id: 'xyz' }],
  ])('rejects %s with 400', (_label, query) => {
    expect(() => parsePractitionerSearch(query)).toThrow(BadRequestException);
  });
});

describe('buildPractitionerWhere', () => {
  const whereFor = (query: Record<string, unknown>) =>
    buildPractitionerWhere(parsePractitionerSearch(query));

  it('no filters → AND: [] (everything)', () => {
    expect(whereFor({})).toEqual({ AND: [] });
  });

  it('combines _id, name and active with AND', () => {
    expect(
      whereFor({ _id: ID, 'name:contains': 'kar', active: 'false' }),
    ).toEqual({
      AND: [
        { id: { in: [ID] } },
        {
          OR: [
            { family: { contains: 'kar', mode: insensitive } },
            { given: { contains: 'kar', mode: insensitive } },
          ],
        },
        { OR: [{ active: false }] },
      ],
    });
  });
});
