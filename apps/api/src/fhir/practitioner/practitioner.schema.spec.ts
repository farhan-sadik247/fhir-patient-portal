import { practitionerSchema } from './practitioner.schema.js';

const valid = {
  resourceType: 'Practitioner',
  name: [{ family: 'Karim', given: ['Nusrat'], prefix: ['Dr.'] }],
};

/** The paths of all problems, e.g. ["name.0"]. Empty = valid. */
function problems(body: unknown): string[] {
  const result = practitionerSchema.safeParse(body);
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('practitionerSchema', () => {
  it('accepts the minimum: resourceType and one name', () => {
    expect(problems(valid)).toEqual([]);
  });

  it('keeps fields it does not check, at every level', () => {
    const body = {
      ...valid,
      address: [{ city: 'Dhaka' }],
      qualification: [
        {
          code: { text: 'MBBS' },
          issuer: { display: 'Dhaka Medical College' },
        },
      ],
    };

    expect(practitionerSchema.parse(body)).toEqual(body);
  });

  it.each<[string, object, string[]]>([
    ['another resourceType', { resourceType: 'Patient' }, ['resourceType']],
    ['no name', { name: undefined }, ['name']],
    ['an empty name list', { name: [] }, ['name']],
    ['a name with only a prefix', { name: [{ prefix: ['Dr.'] }] }, ['name.0']],
    ['active as text', { active: 'true' }, ['active']],
    [
      'a qualification without code',
      { qualification: [{}] },
      ['qualification.0.code'],
    ],
    [
      'an empty code',
      { qualification: [{ code: {} }] },
      ['qualification.0.code'],
    ],
  ])('rejects %s', (_label, change, expected) => {
    expect(problems({ ...valid, ...change })).toEqual(expected);
  });
});
