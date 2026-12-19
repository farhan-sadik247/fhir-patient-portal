import { appointmentSchema } from './appointment.schema.js';

const PATIENT = 'Patient/7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR = 'Practitioner/5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const person = (reference: string) => ({
  actor: { reference },
  status: 'accepted',
});

const valid = {
  resourceType: 'Appointment',
  status: 'booked',
  start: '2035-03-05T04:00:00Z',
  end: '2035-03-05T04:20:00Z',
  participant: [person(PATIENT), person(DOCTOR)],
};

/** "path: message" for every problem, like the validation pipe. */
function problems(body: unknown): string[] {
  const result = appointmentSchema.safeParse(body);
  return (result.error?.issues ?? []).map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );
}

describe('appointmentSchema', () => {
  it('accepts a valid body and keeps fields it does not check', () => {
    const body = { ...valid, priority: 5 };
    expect(appointmentSchema.parse(body)).toEqual(body);
  });

  it('allows other participants next to the two people', () => {
    const room = person('Location/room-3');
    const noActor = { status: 'needs-action' };
    expect(
      problems({
        ...valid,
        participant: [...valid.participant, room, noActor],
      }),
    ).toEqual([]);
  });

  describe('participant', () => {
    it.each<[string, string[], string]>([
      ['no patient', [DOCTOR], 'Patient'],
      ['two patients', [PATIENT, PATIENT, DOCTOR], 'Patient'],
      ['a patient id that is not a UUID', ['Patient/xyz', DOCTOR], 'Patient'],
      [
        'a good and a malformed patient',
        [PATIENT, 'Patient/', DOCTOR],
        'Patient',
      ],
      ['no practitioner', [PATIENT], 'Practitioner'],
      ['two practitioners', [PATIENT, DOCTOR, DOCTOR], 'Practitioner'],
    ])('refuses %s', (_label, references, type) => {
      expect(
        problems({ ...valid, participant: references.map(person) }),
      ).toEqual([`participant: needs exactly one ${type}/<UUID>`]);
    });
  });

  describe('start and end', () => {
    it.each([
      '2035-03-05', //              no time
      '2035-03-05T04:00:00', //     no zone
      '2035-03-05T04:00Z', //       no seconds
      '2035-02-30T04:00:00Z', //    not a real day
      'tomorrow',
    ])('refuses start "%s"', (start) => {
      expect(problems({ ...valid, start })).toEqual([
        expect.stringMatching(/^start: must be a date and time with a zone/),
      ]);
    });

    it.each(['2035-03-05T04:00:00Z', '2035-03-05T03:00:00Z'])(
      'refuses end %s: not after start',
      (end) => {
        expect(problems({ ...valid, end })).toEqual([
          'end: must be after start',
        ]);
      },
    );

    it('compares moments, not text, when the zones differ', () => {
      // 10:10 in Dhaka is 04:10 UTC: after the start, but "bigger" as text too;
      // 04:20 in Dhaka is 22:20 UTC the day before: before the start.
      expect(problems({ ...valid, end: '2035-03-05T10:10:00+06:00' })).toEqual(
        [],
      );
      expect(problems({ ...valid, end: '2035-03-05T04:20:00+06:00' })).toEqual([
        'end: must be after start',
      ]);
    });
  });

  it('refuses a status we do not use', () => {
    expect(problems({ ...valid, status: 'arrived' })).toHaveLength(1);
  });
});
