import { observationSchema } from './observation.schema.js';

const PATIENT = 'Patient/7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR = 'Practitioner/5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER = 'Encounter/3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';
const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';

const loinc = (code: string) => ({
  coding: [{ system: 'http://loinc.org', code }],
});
const category = (code: string) => [{ coding: [{ system: CATEGORY, code }] }];
const mmHg = (code: string, value: number) => ({
  code: loinc(code),
  valueQuantity: { value, unit: 'mmHg' },
});
const mgdl = (value: number) => ({ value, unit: 'mg/dL' });

const sugar = {
  resourceType: 'Observation',
  status: 'final',
  category: category('laboratory'),
  code: { ...loinc('1558-6'), text: 'Fasting blood sugar' },
  subject: { reference: PATIENT },
  performer: [{ reference: DOCTOR }],
  effectiveDateTime: '2026-12-20T03:00:00Z',
  valueQuantity: mgdl(108),
  referenceRange: [{ low: mgdl(70), high: mgdl(100) }],
};
const pressure = {
  ...sugar,
  category: category('vital-signs'),
  code: loinc('85354-9'),
  valueQuantity: undefined,
  referenceRange: undefined,
  component: [mmHg('8480-6', 132), mmHg('8462-4', 86)],
};

/** The path of every problem, e.g. "subject.reference". */
function problemPaths(body: unknown): string[] {
  const result = observationSchema.safeParse(body);
  return (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

describe('observationSchema', () => {
  it('accepts a valid body and keeps fields it does not check', () => {
    const body = { ...sugar, note: [{ text: 'Not fasting?' }] };
    expect(observationSchema.parse(body)).toEqual(body);
  });

  it.each<[string, object]>([
    ['a linked encounter', { encounter: { reference: ENCOUNTER } }],
    ['no performer', { performer: undefined }],
    [
      'a laboratory next to the doctor',
      { performer: [{ display: 'City Lab' }, { reference: DOCTOR }] },
    ],
    ['a test without a LOINC code', { code: { text: 'Local test' } }],
    ['a text result', { valueQuantity: undefined, valueString: 'Positive' }],
    [
      'cancelled without a result',
      { status: 'cancelled', valueQuantity: undefined },
    ],
    ['a range open on one side', { referenceRange: [{ high: mgdl(200) }] }],
  ])('accepts %s', (_label, change) => {
    expect(problemPaths({ ...sugar, ...change })).toEqual([]);
  });

  it.each<[string, object, string]>([
    ['another resource type', { resourceType: 'Patient' }, 'resourceType'],
    ['a status we do not use', { status: 'amended' }, 'status'],
    ['no category', { category: undefined }, 'category'],
    [
      'two categories',
      { category: [...category('laboratory'), ...category('vital-signs')] },
      'category',
    ],
    [
      'a category we do not use',
      { category: category('imaging') },
      'category.0.coding.0.code',
    ],
    ['a code without text or coding', { code: {} }, 'code'],
    ['a malformed LOINC code', { code: loinc('15586') }, 'code.coding'],
    [
      'two LOINC codes',
      {
        code: {
          coding: [...loinc('1558-6').coding, ...loinc('2345-7').coding],
        },
      },
      'code.coding',
    ],
    [
      'a subject that is not a patient',
      { subject: { reference: DOCTOR } },
      'subject.reference',
    ],
    [
      'two practitioners',
      { performer: [{ reference: DOCTOR }, { reference: DOCTOR }] },
      'performer',
    ],
    [
      'a practitioner id that is not a UUID',
      { performer: [{ reference: 'Practitioner/xyz' }] },
      'performer',
    ],
    [
      'a date without a time',
      { effectiveDateTime: '2026-12-20' },
      'effectiveDateTime',
    ],
    [
      'a number without a unit',
      { valueQuantity: { value: 108 } },
      'valueQuantity.unit',
    ],
    ['no result', { valueQuantity: undefined }, ''],
    ['two results', { valueString: 'High' }, ''],
    [
      'a range upside down',
      { referenceRange: [{ low: mgdl(100), high: mgdl(70) }] },
      'referenceRange.0.high',
    ],
    ['an empty range', { referenceRange: [{}] }, 'referenceRange.0'],
  ])('refuses %s', (_label, change, path) => {
    expect(problemPaths({ ...sugar, ...change })).toEqual([path]);
  });
});

describe('blood pressure', () => {
  it('accepts a systolic and a diastolic, in any order', () => {
    expect(problemPaths(pressure)).toEqual([]);
    const reversed = [...pressure.component].reverse();
    expect(problemPaths({ ...pressure, component: reversed })).toEqual([]);
  });

  it.each<[string, object]>([
    ['only the systolic', { component: [mmHg('8480-6', 132)] }],
    [
      'the systolic twice',
      { component: [mmHg('8480-6', 132), mmHg('8480-6', 86)] },
    ],
    [
      'one number',
      { component: undefined, valueQuantity: { value: 132, unit: 'mmHg' } },
    ],
  ])('refuses %s', (_label, change) => {
    expect(problemPaths({ ...pressure, ...change })).toEqual(['component']);
  });
});
