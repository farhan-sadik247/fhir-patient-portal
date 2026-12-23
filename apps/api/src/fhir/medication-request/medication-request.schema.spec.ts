import { medicationRequestSchema } from './medication-request.schema.js';

const PATIENT = 'Patient/7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR = 'Practitioner/5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER = 'Encounter/3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';

const repeat = {
  frequency: 2,
  period: 1,
  periodUnit: 'd',
  timeOfDay: ['08:00:00', '20:00:00'],
  boundsPeriod: { start: '2026-12-23', end: '2026-12-29' },
};

const valid = {
  resourceType: 'MedicationRequest',
  status: 'active',
  intent: 'order',
  medicationCodeableConcept: { text: 'Amoxicillin 500 mg capsule' },
  subject: { reference: PATIENT },
  requester: { reference: DOCTOR },
  authoredOn: '2026-12-23T04:15:00Z',
  dosageInstruction: [
    {
      text: '1 capsule twice a day for 7 days',
      timing: { repeat },
      doseAndRate: [{ doseQuantity: { value: 1, unit: 'capsule' } }],
    },
  ],
};

/** The path of every problem, e.g. "subject.reference". */
function problemPaths(body: unknown): string[] {
  const result = medicationRequestSchema.safeParse(body);
  return (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

/** A valid body with some fields of `repeat` changed. */
const withRepeat = (change: object) => ({
  ...valid,
  dosageInstruction: [
    { text: 'x', timing: { repeat: { ...repeat, ...change } } },
  ],
});

describe('medicationRequestSchema', () => {
  it('accepts a valid body and keeps fields it does not check', () => {
    const body = { ...valid, note: [{ text: 'Finish the whole course' }] };
    expect(medicationRequestSchema.parse(body)).toEqual(body);
  });

  it.each<[string, object]>([
    ['a linked encounter', { encounter: { reference: ENCOUNTER } }],
    [
      '"when needed", without a timing',
      { dosageInstruction: [{ text: 'When needed', asNeededBoolean: true }] },
    ],
  ])('accepts %s', (_label, change) => {
    expect(problemPaths({ ...valid, ...change })).toEqual([]);
  });

  it.each<[string, object, string]>([
    ['another resource type', { resourceType: 'Patient' }, 'resourceType'],
    ['a status we do not use', { status: 'draft' }, 'status'],
    ['an intent other than order', { intent: 'plan' }, 'intent'],
    [
      'a medicine without a name',
      { medicationCodeableConcept: { text: ' ' } },
      'medicationCodeableConcept.text',
    ],
    ['no patient', { subject: undefined }, 'subject'],
    [
      'a requester that is not a practitioner',
      { requester: { reference: PATIENT } },
      'requester.reference',
    ],
    [
      'an encounter link to something else',
      { encounter: { reference: PATIENT } },
      'encounter.reference',
    ],
    ['authoredOn without a time', { authoredOn: '2026-12-23' }, 'authoredOn'],
    ['no instructions', { dosageInstruction: [] }, 'dosageInstruction'],
    [
      '6 instructions',
      { dosageInstruction: Array(6).fill({ text: 'x' }) },
      'dosageInstruction',
    ],
    [
      'an instruction without a text',
      { dosageInstruction: [{ timing: { repeat } }] },
      'dosageInstruction.0.text',
    ],
    [
      'a dose of 0',
      {
        dosageInstruction: [
          {
            text: 'x',
            doseAndRate: [{ doseQuantity: { value: 0, unit: 'ml' } }],
          },
        ],
      },
      'dosageInstruction.0.doseAndRate.0.doseQuantity.value',
    ],
  ])('refuses %s', (_label, change, path) => {
    expect(problemPaths({ ...valid, ...change })).toEqual([path]);
  });
});

describe('timing.repeat', () => {
  it.each<[string, object]>([
    ['every second day', { period: 2 }],
    [
      'a one-day course',
      { boundsPeriod: { start: '2026-12-23', end: '2026-12-23' } },
    ],
    [
      'exactly 366 days',
      { boundsPeriod: { start: '2027-01-01', end: '2028-01-01' } },
    ],
  ])('accepts %s', (_label, change) => {
    expect(problemPaths(withRepeat(change))).toEqual([]);
  });

  it.each<[string, object, string]>([
    ['fewer times than frequency', { timeOfDay: ['08:00:00'] }, '.timeOfDay'],
    [
      'the same time twice',
      { timeOfDay: ['08:00:00', '08:00:00'] },
      '.timeOfDay',
    ],
    [
      'a time without seconds',
      { timeOfDay: ['08:00', '20:00:00'] },
      '.timeOfDay.0',
    ],
    [
      'a time that does not exist',
      { timeOfDay: ['08:00:00', '24:00:00'] },
      '.timeOfDay.1',
    ],
    ['a frequency of 0', { frequency: 0, timeOfDay: [] }, '.frequency'],
    [
      '25 times a day',
      {
        frequency: 25,
        timeOfDay: Array.from(
          { length: 25 },
          (_, minute) => `08:${String(minute).padStart(2, '0')}:00`,
        ),
      },
      '.frequency',
    ],
    [
      '367 days',
      { boundsPeriod: { start: '2027-01-01', end: '2028-01-02' } },
      '.boundsPeriod.end',
    ],
    ['half a period', { period: 0.5 }, '.period'],
    ['a unit other than days', { periodUnit: 'h' }, '.periodUnit'],
    [
      'an end before the start',
      { boundsPeriod: { start: '2026-12-23', end: '2026-12-22' } },
      '.boundsPeriod.end',
    ],
    ['no end', { boundsPeriod: { start: '2026-12-23' } }, '.boundsPeriod.end'],
    [
      'a month instead of a day',
      { boundsPeriod: { start: '2026-12', end: '2026-12-29' } },
      '.boundsPeriod.start',
    ],
    ['a field the reminders would ignore', { dayOfWeek: ['mon'] }, ''],
  ])('refuses %s', (_label, change, path) => {
    expect(problemPaths(withRepeat(change))).toEqual([
      `dosageInstruction.0.timing.repeat${path}`,
    ]);
  });
});
