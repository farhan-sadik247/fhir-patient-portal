import { appointmentSchema } from '../../src/fhir/appointment/appointment.schema.js';
import { encounterSchema } from '../../src/fhir/encounter/encounter.schema.js';
import { isSlot } from '../../src/slots/slots.js';
import { PATIENTS, PRACTITIONERS } from './seed-data.js';
import {
  VISITS,
  seedAppointment,
  seedEncounter,
  timeOf,
  tookPlace,
} from './seed-visits.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const idOf = () => ID;

// Late evening in UTC, when it is already the next day in Dhaka.
const NOW = new Date('2026-12-22T20:00:00Z');

describe('seed visits', () => {
  it('uses only seeded people', () => {
    const doctors = PRACTITIONERS.map((person) => person.email);
    const patients = PATIENTS.map((person) => person.email);
    for (const visit of VISITS) {
      expect(doctors).toContain(visit.doctor);
      expect(patients).toContain(visit.patient);
    }
  });

  it.each(VISITS)('$kind on day $day is valid FHIR, on a slot', (visit) => {
    expect(isSlot(timeOf(visit, NOW))).toBe(true);

    const appointment = seedAppointment(visit, NOW, idOf);
    if (visit.kind === 'walk-in') {
      expect(appointment).toBeUndefined();
    } else {
      expect(appointmentSchema.safeParse(appointment).error).toBeUndefined();
    }
    if (tookPlace(visit)) {
      const encounter = seedEncounter(visit, NOW, idOf, appointment && ID);
      expect(encounterSchema.safeParse(encounter).error).toBeUndefined();
      expect(!!encounter.appointment).toBe(visit.kind !== 'walk-in');
    }
  });

  it('booked ones are in the future, all others in the past', () => {
    for (const visit of VISITS) {
      const { start } = timeOf(visit, NOW);
      expect(start > NOW).toBe(visit.kind === 'booked');
    }
  });

  it('never gives a doctor two visits in the same slot', () => {
    const keys = VISITS.map((v) => `${v.doctor} ${v.day} ${v.slot}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
