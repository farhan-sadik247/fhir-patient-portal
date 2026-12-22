import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { parseEncounterSearch } from './encounter-search.js';
import { buildEncounterWhere } from './encounter-where.js';

const ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const OTHER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: ID };

describe('Encounter search → where', () => {
  it('turns every parameter into its own AND entry', () => {
    const search = parseEncounterSearch({
      _id: ID,
      patient: `Patient/${ID}`,
      practitioner: `${ID},Practitioner/${OTHER_ID}`,
      date: ['ge2035-03-05', 'lt2035-03-07'],
      status: 'in-progress,finished',
      nonsense: 'ignored',
    });

    expect(buildEncounterWhere(search, ADMIN)).toEqual({
      AND: [
        {},
        { id: { in: [ID] } },
        { patientId: { in: [ID] } },
        { practitionerId: { in: [ID, OTHER_ID] } },
        { OR: [{ periodStart: { gte: new Date('2035-03-05') } }] },
        { OR: [{ periodStart: { lt: new Date('2035-03-07') } }] },
        { status: { in: ['in-progress', 'finished'] } },
      ],
    });
    expect(search.applied.map(([key]) => key)).not.toContain('nonsense');
  });

  it("asking for someone else's encounters keeps the own-only rule", () => {
    const search = parseEncounterSearch({ patient: OTHER_ID });

    expect(buildEncounterWhere(search, PATIENT)).toEqual({
      AND: [{ patientId: ID }, { patientId: { in: [OTHER_ID] } }],
    });
  });

  it.each([
    { patient: `Practitioner/${ID}` }, // wrong type
    { date: 'yesterday' },
    { status: 'booked' }, // an Appointment status
  ])('400 for %j', (query) => {
    expect(() => parseEncounterSearch(query)).toThrow(BadRequestException);
  });
});
