import { patientSchema } from './patient.schema.js';

const valid = {
  resourceType: 'Patient',
  name: [{ use: 'official', family: 'Hossain', given: ['Rahim'] }],
  gender: 'male',
  birthDate: '1990-05-20',
};

/** The paths of every issue, joined the way the pipe joins them ("name.0"). */
function issuePaths(body: unknown): string[] {
  const result = patientSchema.safeParse(body);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.path.join('.'));
}

describe('patientSchema', () => {
  it('accepts a minimal valid patient', () => {
    expect(patientSchema.safeParse(valid).success).toBe(true);
  });

  it.each(['1990', '1990-05', '1990-05-20', '2024-02-29'])(
    'accepts birthDate %s',
    (birthDate) => {
      expect(issuePaths({ ...valid, birthDate })).toEqual([]);
    },
  );

  it('keeps fields it does not check (no silent data loss)', () => {
    const body = {
      ...valid,
      address: [{ city: 'Dhaka', country: 'BD' }],
      name: [{ family: 'Hossain', prefix: ['Mr.'] }],
    };

    const result = patientSchema.parse(body);

    expect(result.address).toEqual([{ city: 'Dhaka', country: 'BD' }]);
    expect(result.name[0]).toMatchObject({ prefix: ['Mr.'] });
  });

  it('accepts optional id, meta, active and telecom', () => {
    const body = {
      ...valid,
      id: 'abc',
      meta: { versionId: '3' },
      active: true,
      telecom: [{ system: 'phone', value: '+8801700000000', use: 'mobile' }],
    };
    expect(issuePaths(body)).toEqual([]);
  });

  it.each<[string, unknown, string[]]>([
    ['no body', undefined, ['']],
    ['an array', [valid], ['']],
    [
      'another resource type',
      { ...valid, resourceType: 'Observation' },
      ['resourceType'],
    ],
    ['a missing name', { ...valid, name: undefined }, ['name']],
    ['an empty name list', { ...valid, name: [] }, ['name']],
    [
      'a name with neither family nor given',
      { ...valid, name: [{ use: 'official' }] },
      ['name.0'],
    ],
    [
      'an empty given list only',
      { ...valid, name: [{ given: [] }] },
      ['name.0'],
    ],
    [
      'an empty family',
      { ...valid, name: [{ family: '  ' }] },
      ['name.0.family', 'name.0'],
    ],
    [
      'an unknown name use',
      { ...valid, name: [{ use: 'nick', family: 'X' }] },
      ['name.0.use'],
    ],
    ['an unknown gender', { ...valid, gender: 'banana' }, ['gender']],
    ['a missing gender', { ...valid, gender: undefined }, ['gender']],
    ['a missing birthDate', { ...valid, birthDate: undefined }, ['birthDate']],
    [
      'a birthDate with time',
      { ...valid, birthDate: '1990-05-20T10:00:00Z' },
      ['birthDate'],
    ],
    [
      'an impossible birthDate',
      { ...valid, birthDate: '1990-02-30' },
      ['birthDate'],
    ],
    ['a non-leap Feb 29', { ...valid, birthDate: '2023-02-29' }, ['birthDate']],
    [
      'a bad telecom system',
      { ...valid, telecom: [{ system: 'pigeon' }] },
      ['telecom.0.system'],
    ],
    ['active as a string', { ...valid, active: 'yes' }, ['active']],
  ])('rejects %s', (_label, body, paths) => {
    expect(issuePaths(body)).toEqual(paths);
  });

  it('reports every problem at once, not just the first', () => {
    const paths = issuePaths({
      resourceType: 'Patient',
      gender: 'banana',
      birthDate: 'soon',
    });
    expect(paths).toEqual(['name', 'gender', 'birthDate']);
  });
});
