import { BadRequestException } from '@nestjs/common';
import {
  type SearchParam,
  parseDateParam,
  parseDateSearch,
  parsePaging,
  parseStringParam,
  parseTokenParam,
  readSearchParams,
  splitOr,
} from './search-params.js';

/** Shortcut: the parameters for a query object. */
const read = (query: Record<string, unknown>): SearchParam[] =>
  readSearchParams(query);

/** Shortcut: the single parameter of a one-key query. */
const one = (query: Record<string, unknown>): SearchParam => read(query)[0];

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('readSearchParams', () => {
  it('splits name and modifier, and keeps repeats as separate values', () => {
    expect(
      read({ 'family:exact': 'Khan', birthdate: ['ge1990', 'lt2000'] }),
    ).toEqual([
      {
        key: 'family:exact',
        name: 'family',
        modifier: 'exact',
        values: ['Khan'],
      },
      {
        key: 'birthdate',
        name: 'birthdate',
        modifier: undefined,
        values: ['ge1990', 'lt2000'],
      },
    ]);
  });

  it('drops empty values and parameters left with none', () => {
    expect(
      read({ family: '', gender: ',', given: ['', ',,', 'Rahim'] }),
    ).toEqual([
      { key: 'given', name: 'given', modifier: undefined, values: ['Rahim'] },
    ]);
  });

  it('rejects non-string values (nested query objects)', () => {
    expect(() => read({ a: { b: '1' } })).toThrow(BadRequestException);
  });
});

describe('splitOr', () => {
  it('splits on commas and drops empty pieces', () => {
    expect(splitOr('male,,female')).toEqual(['male', 'female']);
  });
});

describe('parseStringParam', () => {
  it.each([
    ['family', 'start'],
    ['family:contains', 'contains'],
    ['family:exact', 'exact'],
  ])('%s → mode %s', (key, mode) => {
    expect(parseStringParam(one({ [key]: 'Kh' }))).toEqual([
      [{ mode, value: 'Kh' }],
    ]);
  });

  it('commas are OR, repeats are AND', () => {
    expect(parseStringParam(one({ name: ['Rahim,Karim', 'Khan'] }))).toEqual([
      [
        { mode: 'start', value: 'Rahim' },
        { mode: 'start', value: 'Karim' },
      ],
      [{ mode: 'start', value: 'Khan' }],
    ]);
  });

  it('rejects an unknown modifier', () => {
    expect(() => parseStringParam(one({ 'family:missing': 'true' }))).toThrow(
      'Unsupported modifier ":missing" on family',
    );
  });
});

describe('parseTokenParam', () => {
  it('returns the codes as AND-of-ORs', () => {
    expect(parseTokenParam(one({ gender: 'male,female' }))).toEqual([
      ['male', 'female'],
    ]);
  });

  it('rejects a code outside the allowed list', () => {
    expect(() =>
      parseTokenParam(one({ gender: 'femal' }), ['male', 'female']),
    ).toThrow('Invalid value "femal" for gender: expected one of male, female');
  });

  it('rejects any modifier', () => {
    expect(() => parseTokenParam(one({ 'gender:not': 'male' }))).toThrow(
      BadRequestException,
    );
  });
});

describe('parseDateSearch', () => {
  it.each([
    // value,         gte,            lt
    ['1990', '1990-01-01', '1991-01-01'],
    ['1990-05', '1990-05-01', '1990-06-01'],
    ['1990-05-20', '1990-05-20', '1990-05-21'],
    ['eq1990-12', '1990-12-01', '1991-01-01'], // month rolls over into next year
    ['2000-02-29', '2000-02-29', '2000-03-01'], // leap day
  ])('%s (eq) → [%s, %s)', (value, gte, lt) => {
    expect(parseDateSearch(value, 'birthdate')).toEqual({
      gte: utc(gte),
      lt: utc(lt),
    });
  });

  it.each([
    ['ge1990', { gte: utc('1990-01-01') }],
    ['gt1990', { gte: utc('1991-01-01') }], // after the whole year
    ['le1990', { lt: utc('1991-01-01') }],
    ['lt1990', { lt: utc('1990-01-01') }], // before the whole year
  ])('%s → open range', (value, expected) => {
    expect(parseDateSearch(value, 'birthdate')).toEqual(expected);
  });

  it('keeps years below 100 as written (not 19xx)', () => {
    expect(parseDateSearch('0050', 'birthdate').gte?.toISOString()).toBe(
      '0050-01-01T00:00:00.000Z',
    );
  });

  it.each(['ne1990', 'sa1990', 'eb1990', 'ap1990'])(
    'rejects the unsupported prefix in %s',
    (value) => {
      expect(() => parseDateSearch(value, 'birthdate')).toThrow(
        'Unsupported prefix',
      );
    },
  );

  it.each([
    'banana',
    '90',
    '1990-13',
    '1990-02-30',
    '2001-02-29', // not a leap year
    '1990-05-20T10:00:00Z', // times not supported
    'xx1990',
  ])('rejects the invalid date %s', (value) => {
    expect(() => parseDateSearch(value, 'birthdate')).toThrow(
      `Invalid value "${value}" for birthdate`,
    );
  });
});

describe('parseDateParam', () => {
  it('turns repeats into AND (a range)', () => {
    expect(parseDateParam(one({ birthdate: ['ge1990', 'lt2000'] }))).toEqual([
      [{ gte: utc('1990-01-01') }],
      [{ lt: utc('2000-01-01') }],
    ]);
  });
});

describe('parsePaging', () => {
  it('defaults to 20 and 0', () => {
    expect(parsePaging(read({}))).toEqual({ count: 20, offset: 0 });
  });

  it('reads both values', () => {
    expect(parsePaging(read({ _count: '5', _offset: '10' }))).toEqual({
      count: 5,
      offset: 10,
    });
  });

  it('allows _count=0 (total only)', () => {
    expect(parsePaging(read({ _count: '0' })).count).toBe(0);
  });

  it('reduces _count above 100 to 100', () => {
    expect(parsePaging(read({ _count: '500' })).count).toBe(100);
  });

  it.each([
    [{ _count: '-1' }],
    [{ _count: '2.5' }],
    [{ _offset: 'abc' }],
    [{ _count: ['5', '6'] }],
    [{ _count: '5,6' }],
  ])('rejects %j', (query) => {
    expect(() => parsePaging(read(query))).toThrow(BadRequestException);
  });
});
