import { medicationRequestSchema } from '../../src/fhir/medication-request/medication-request.schema.js';
import { observationSchema } from '../../src/fhir/observation/observation.schema.js';
import {
  RECORDS,
  type SavedVisit,
  seedPrescription,
  seedResult,
} from './seed-records.js';
import { VISITS, timeOf, tookPlace } from './seed-visits.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const NOW = new Date('2026-12-23T06:00:00Z');

const visitsOf = (doctor: string, patient: string) =>
  VISITS.filter(
    (visit) =>
      visit.doctor === doctor && visit.patient === patient && tookPlace(visit),
  );

/** Every record, with the saved visit it belongs to. */
const all = RECORDS.map((records) => {
  const saved: SavedVisit = {
    encounterId: ID,
    patientId: ID,
    practitionerId: ID,
    start: timeOf(visitsOf(records.doctor, records.patient)[0], NOW).start,
  };
  return {
    prescriptions: records.prescriptions.map((p) =>
      seedPrescription(p, saved, NOW),
    ),
    results: records.results.map((r) => seedResult(r, saved)),
  };
});
const prescriptions = all.flatMap((records) => records.prescriptions);
const results = all.flatMap((records) => records.results);

describe('seed records', () => {
  it('each belong to exactly one visit that took place', () => {
    for (const { doctor, patient } of RECORDS) {
      expect(visitsOf(doctor, patient)).toHaveLength(1);
    }
  });

  it('are valid FHIR', () => {
    for (const prescription of prescriptions) {
      expect(
        medicationRequestSchema.safeParse(prescription).error,
      ).toBeUndefined();
    }
    for (const result of results) {
      expect(observationSchema.safeParse(result).error).toBeUndefined();
    }
  });

  it('show an active, a completed and a "when needed" prescription', () => {
    const statuses = prescriptions.map((p) => p.status);
    expect(statuses).toContain('active');
    expect(statuses).toContain('completed');
    expect(
      prescriptions.some((p) => p.dosageInstruction?.[0].asNeededBoolean),
    ).toBe(true);
  });

  it('start the day after the visit and last the given days', () => {
    const visit: SavedVisit = {
      encounterId: ID,
      patientId: ID,
      practitionerId: ID,
      start: new Date('2026-12-22T04:00:00Z'),
    };
    const request = seedPrescription(
      {
        medicine: 'x',
        amount: 1,
        unit: 'tablet',
        schedule: { times: ['08:00:00', '20:00:00'], days: 7 },
      },
      visit,
      NOW,
    );
    expect(request.dosageInstruction?.[0]).toMatchObject({
      text: '1 tablet twice a day for 7 days',
      timing: {
        repeat: { boundsPeriod: { start: '2026-12-23', end: '2026-12-29' } },
      },
    });
  });

  it('an older result has an earlier date and no encounter', () => {
    const visit: SavedVisit = {
      encounterId: ID,
      patientId: ID,
      practitionerId: ID,
      start: new Date('2026-12-22T04:00:00Z'),
    };
    const older = seedResult(
      { test: 'sugar', value: 151, daysBefore: 30 },
      visit,
    );
    expect(older.effectiveDateTime).toBe('2026-11-22T04:00:00.000Z');
    expect(older.encounter).toBeUndefined();
  });
});
