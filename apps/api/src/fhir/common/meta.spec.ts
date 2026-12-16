import { buildMeta } from './meta.js';

describe('buildMeta', () => {
  it('turns the version number and date into FHIR strings', () => {
    const meta = buildMeta(3, new Date('2026-12-16T10:00:00Z'));

    expect(meta).toEqual({
      versionId: '3',
      lastUpdated: '2026-12-16T10:00:00.000Z',
    });
  });

  it('always writes lastUpdated in UTC (ends with Z)', () => {
    // Same moment written with a +06:00 offset (Dhaka time).
    const meta = buildMeta(1, new Date('2026-12-16T16:00:00+06:00'));

    expect(meta.lastUpdated).toBe('2026-12-16T10:00:00.000Z');
  });
});
