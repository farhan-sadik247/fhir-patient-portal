import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  type InsightsClient,
  InsightsUnavailableError,
} from './insights.client.js';
import { trendQuerySchema } from './trend.schema.js';
import { TrendsService } from './trends.service.js';

const PATIENT_ID = '3f2b8c1e-5d4a-4c7b-9e21-7a6f0d1c2b3a';
const OTHER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const GLUCOSE = '1558-6';

const patient: AuthUser = {
  userId: 'u1',
  role: 'patient',
  patientId: PATIENT_ID,
  practitionerId: null,
};
const doctor: AuthUser = {
  userId: 'u2',
  role: 'practitioner',
  patientId: null,
  practitionerId: OTHER_ID,
};

const loinc = (code: string) => ({
  coding: [{ system: 'http://loinc.org', code }],
});
const row = (resource: object) => ({
  id: 'o1',
  versionId: 1,
  lastUpdated: new Date(),
  resource: { effectiveDateTime: '2026-12-17T18:00:00Z', ...resource },
});

describe('TrendsService', () => {
  const prisma = { observation: { findMany: vi.fn() } };
  const insights = { findTrend: vi.fn() };
  const service = new TrendsService(
    prisma as unknown as PrismaService,
    insights as unknown as InsightsClient,
  );
  const whereSent = () =>
    prisma.observation.findMany.mock.calls[0][0].where.AND[1];

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.observation.findMany.mockResolvedValue([]);
  });

  it('a patient means themself; only final results', async () => {
    await service.find({ code: GLUCOSE }, patient);
    expect(whereSent()).toEqual({
      patientId: PATIENT_ID,
      code: GLUCOSE,
      status: 'final',
    });
  });

  it('a doctor must say which patient', async () => {
    await expect(service.find({ code: GLUCOSE }, doctor)).rejects.toThrow(
      BadRequestException,
    );
    await service.find({ code: GLUCOSE, patient: PATIENT_ID }, doctor);
    expect(whereSent().patientId).toBe(PATIENT_ID);
  });

  it('sends only the numbers, never who it is about', async () => {
    const valueQuantity = { value: 108, unit: 'mg/dL' };
    prisma.observation.findMany.mockResolvedValue([
      row({
        code: loinc(GLUCOSE),
        subject: { reference: `Patient/${PATIENT_ID}` },
        valueQuantity,
      }),
      row({ code: loinc(GLUCOSE), valueString: 'too little blood' }),
    ]);
    await service.find({ code: GLUCOSE }, patient);

    expect(insights.findTrend).toHaveBeenCalledWith(GLUCOSE, [
      {
        effectiveDateTime: '2026-12-17T18:00:00Z',
        valueQuantity,
        referenceRange: undefined,
      },
    ]);
  });

  it('takes one of the two pressures out of a blood pressure', async () => {
    const pressure = (code: string, value: number) => ({
      code: loinc(code),
      valueQuantity: { value, unit: 'mmHg' },
    });
    prisma.observation.findMany.mockResolvedValue([
      row({
        code: loinc('85354-9'),
        component: [pressure('8480-6', 132), pressure('8462-4', 86)],
      }),
    ]);
    await service.find({ code: '8462-4' }, patient);

    expect(whereSent().code).toBe('85354-9');
    const [reading] = insights.findTrend.mock.calls[0][1];
    expect(reading.valueQuantity.value).toBe(86);
  });

  it('FastAPI down: 503. Anything else is not hidden', async () => {
    insights.findTrend.mockRejectedValue(new InsightsUnavailableError('down'));
    await expect(service.find({ code: GLUCOSE }, patient)).rejects.toThrow(
      ServiceUnavailableException,
    );

    insights.findTrend.mockRejectedValue(new Error('a bug'));
    await expect(service.find({ code: GLUCOSE }, patient)).rejects.toThrow(
      'a bug',
    );
  });
});

describe('trendQuerySchema', () => {
  it.each([
    {},
    { code: 'glucose' },
    { code: '85354-9' }, // two values: which one?
    { code: GLUCOSE, patient: '1' },
  ])('refuses %j', (query) => {
    expect(trendQuerySchema.safeParse(query).success).toBe(false);
  });
});
