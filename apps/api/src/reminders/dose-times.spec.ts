import type {
  Dosage,
  MedicationRequest as FhirMedicationRequest,
} from '@medplum/fhirtypes';
import { type DoseSchedule, momentsOf, upcomingDoses } from './dose-times.js';

const LONG_AGO = new Date('2020-01-01T00:00:00Z');

const schedule: DoseSchedule = {
  start: '2026-12-23',
  end: '2026-12-24',
  period: 1,
  timeOfDay: ['08:00:00', '20:00:00'],
};
const iso = (moments: Date[]) => moments.map((moment) => moment.toISOString());

describe('momentsOf', () => {
  it('twice a day for two days, Dhaka time as UTC', () => {
    expect(iso(momentsOf(schedule))).toEqual([
      '2026-12-23T02:00:00.000Z',
      '2026-12-23T14:00:00.000Z',
      '2026-12-24T02:00:00.000Z',
      '2026-12-24T14:00:00.000Z',
    ]);
  });

  it('01:00 in Dhaka is the evening before in UTC', () => {
    const night = { ...schedule, end: schedule.start, timeOfDay: ['01:00:00'] };
    expect(iso(momentsOf(night))).toEqual(['2026-12-22T19:00:00.000Z']);
  });

  it.each<[string, Partial<DoseSchedule>, string[]]>([
    ['a one-day course', { end: '2026-12-23' }, ['2026-12-23']],
    [
      'every second day, last day included',
      { end: '2026-12-27', period: 2 },
      ['2026-12-23', '2026-12-25', '2026-12-27'],
    ],
    [
      'every second day, last day not hit',
      { end: '2026-12-26', period: 2 },
      ['2026-12-23', '2026-12-25'],
    ],
    [
      'over New Year',
      { start: '2026-12-31', end: '2027-01-01' },
      ['2026-12-31', '2027-01-01'],
    ],
    [
      'over a leap day',
      { start: '2028-02-28', end: '2028-03-01' },
      ['2028-02-28', '2028-02-29', '2028-03-01'],
    ],
  ])('%s', (_label, change, days) => {
    const moments = momentsOf({
      ...schedule,
      timeOfDay: ['08:00:00'],
      ...change,
    });
    expect(iso(moments)).toEqual(days.map((day) => `${day}T02:00:00.000Z`));
  });
});

describe('upcomingDoses', () => {
  /** An active prescription with one instruction per list of times. */
  const request = (...times: string[][]): FhirMedicationRequest => ({
    resourceType: 'MedicationRequest',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: { text: 'Metformin 500 mg tablet' },
    subject: { reference: 'Patient/1' },
    dosageInstruction: times.map((timeOfDay): Dosage => ({
      text: 'x',
      timing: {
        repeat: {
          frequency: timeOfDay.length,
          period: 1,
          periodUnit: 'd',
          timeOfDay,
          boundsPeriod: { start: '2026-12-23', end: '2026-12-24' },
        },
      },
    })),
  });

  it('sorts by time, whatever order the times are written in', () => {
    const doses = upcomingDoses(request(['20:00:00', '08:00:00']), LONG_AGO);
    expect(iso(doses)).toEqual([
      '2026-12-23T02:00:00.000Z',
      '2026-12-23T14:00:00.000Z',
      '2026-12-24T02:00:00.000Z',
      '2026-12-24T14:00:00.000Z',
    ]);
  });

  it('leaves out past doses, and one that is due right now', () => {
    const now = new Date('2026-12-23T14:00:00Z');
    const doses = upcomingDoses(request(['08:00:00', '20:00:00']), now);
    expect(iso(doses)).toEqual([
      '2026-12-24T02:00:00.000Z',
      '2026-12-24T14:00:00.000Z',
    ]);
  });

  it('two instructions at the same moment are one dose time', () => {
    const doses = upcomingDoses(
      request(['08:00:00'], ['08:00:00', '20:00:00']),
      LONG_AGO,
    );
    expect(doses).toHaveLength(4);
  });

  it('nothing for "when needed"', () => {
    const whenNeeded: FhirMedicationRequest = {
      ...request(),
      dosageInstruction: [{ text: 'When needed', asNeededBoolean: true }],
    };
    expect(upcomingDoses(whenNeeded, LONG_AGO)).toEqual([]);
  });

  it.each(['completed', 'stopped', 'cancelled'] as const)(
    'nothing for a %s prescription',
    (status) => {
      const ended = { ...request(['08:00:00']), status };
      expect(upcomingDoses(ended, LONG_AGO)).toEqual([]);
    },
  );

  it('throws for a timing the schema would refuse', () => {
    const broken: FhirMedicationRequest = {
      ...request(),
      dosageInstruction: [{ text: 'x', timing: { repeat: { period: 1 } } }],
    };
    expect(() => upcomingDoses(broken, LONG_AGO)).toThrow('timing.repeat');
  });
});
