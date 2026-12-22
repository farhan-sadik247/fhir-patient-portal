import { encounterSchema } from './encounter.schema.js';

const PATIENT = 'Patient/7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR = 'Practitioner/5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const APPOINTMENT = 'Appointment/9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';
const START = '2026-12-20T04:00:00Z';
const END = '2026-12-20T04:18:00Z';

const doctor = { individual: { reference: DOCTOR } };

const valid = {
  resourceType: 'Encounter',
  status: 'in-progress',
  class: { code: 'AMB' },
  subject: { reference: PATIENT },
  participant: [doctor],
  period: { start: START },
};

/** The path of every problem, e.g. "class.code". */
function problemPaths(body: unknown): string[] {
  const result = encounterSchema.safeParse(body);
  return (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

describe('encounterSchema', () => {
  it('accepts a valid body and keeps fields it does not check', () => {
    const body = { ...valid, reasonCode: [{ text: 'Follow-up' }] };
    expect(encounterSchema.parse(body)).toEqual(body);
  });

  it.each<[string, object]>([
    ['a linked appointment', { appointment: [{ reference: APPOINTMENT }] }],
    [
      'a nurse next to the doctor',
      { participant: [doctor, { individual: { display: 'Nurse Mitu' } }] },
    ],
    ['planned without a period', { status: 'planned', period: undefined }],
    ['cancelled without a period', { status: 'cancelled', period: undefined }],
    ['finished', { status: 'finished', period: { start: START, end: END } }],
  ])('accepts %s', (_label, change) => {
    expect(problemPaths({ ...valid, ...change })).toEqual([]);
  });

  it.each<[string, object, string]>([
    ['no practitioner', { participant: [] }, 'participant'],
    ['two practitioners', { participant: [doctor, doctor] }, 'participant'],
    [
      'an appointment link to something else',
      { appointment: [{ reference: PATIENT }] },
      'appointment.0.reference',
    ],
    [
      'two appointments',
      { appointment: [{ reference: APPOINTMENT }, { reference: APPOINTMENT }] },
      'appointment',
    ],
    ['in-progress without a start', { period: undefined }, 'period.start'],
    ['finished without an end', { status: 'finished' }, 'period.end'],
    [
      'a start without a zone',
      { period: { start: '2026-12-20T04:00:00' } },
      'period.start',
    ],
    [
      'an end before the start',
      { period: { start: END, end: START } },
      'period.end',
    ],

    ['another resource type', { resourceType: 'Patient' }, 'resourceType'],
    ['a status we do not use', { status: 'arrived' }, 'status'],
    ['no class', { class: undefined }, 'class'],
    ['a class without a code', { class: { display: 'x' } }, 'class.code'],
    ['no subject', { subject: undefined }, 'subject'],
    [
      'a subject that is not a patient',
      { subject: { reference: DOCTOR } },
      'subject.reference',
    ],
    [
      'a patient id that is not a UUID',
      { subject: { reference: 'Patient/xyz' } },
      'subject.reference',
    ],
  ])('refuses %s', (_label, change, path) => {
    expect(problemPaths({ ...valid, ...change })).toEqual([path]);
  });
});
