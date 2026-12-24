import { completeDrafts } from './complete-drafts.js';

const PATIENT_ID = '3f2b8c1e-5d4a-4c7b-9e21-7a6f0d1c2b3a';
const NOW = new Date('2026-12-24T06:00:00Z');

/** One result as FastAPI sends it. */
const draft = (more: object = {}) => ({
  resourceType: 'Observation',
  status: 'preliminary',
  category: [
    {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/observation-category',
          code: 'laboratory',
        },
      ],
    },
  ],
  code: { coding: [{ system: 'http://loinc.org', code: '718-7' }], text: 'Hb' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  valueQuantity: { value: 12.4, unit: 'g/dL' },
  ...more,
});

const complete = (more?: object) =>
  completeDrafts([draft(more)], PATIENT_ID, '2026-12-20', NOW)[0];

describe('completeDrafts', () => {
  it("uses the report's own date, as the start of that day in Dhaka", () => {
    expect(complete({ effectiveDateTime: '2026-12-18' })).toMatchObject({
      effectiveDateTime: '2026-12-17T18:00:00.000Z',
      valueQuantity: { value: 12.4, unit: 'g/dL' },
    });
  });

  it.each([
    ['no date', {}],
    ['a date in the future', { effectiveDateTime: '2027-12-18' }],
  ])('%s: uses the date the patient entered', (_name, more) => {
    expect(complete(more)?.effectiveDateTime).toBe('2026-12-19T18:00:00.000Z');
  });

  it('sets the patient and the status itself', () => {
    const result = complete({
      status: 'final',
      subject: { reference: 'Patient/00000000-0000-4000-8000-000000000000' },
    });
    expect(result?.status).toBe('preliminary');
    expect(result?.subject.reference).toBe(`Patient/${PATIENT_ID}`);
  });

  it('refuses a draft that POST /fhir/Observation would refuse', () => {
    expect(() => complete({ valueQuantity: { value: 12.4 } })).toThrow(/unit/);
  });
});
