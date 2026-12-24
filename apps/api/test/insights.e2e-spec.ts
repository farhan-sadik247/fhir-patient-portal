import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toObservationData } from './../src/fhir/observation/observation.mapper.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import {
  InsightsClient,
  InsightsUnavailableError,
} from './../src/insights/insights.client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const URL = '/api/insights/trends?code=1558-6';

// Needs Postgres and Redis, but not FastAPI: its client is replaced.
describe('Trends (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rahim: string;
  let ayesha: string;
  const findTrend = vi.fn();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(InsightsClient)
      .useValue({ findTrend })
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const patient = async (family: string) =>
      (
        await prisma.patient.create({
          data: toPatientData({ resourceType: 'Patient', name: [{ family }] }),
        })
      ).id;
    rahim = await patient('E2etrrahim');
    ayesha = await patient('E2etrayesha');

    const result = (
      patientId: string,
      value: number,
      status: 'final' | 'preliminary',
    ) =>
      toObservationData({
        resourceType: 'Observation',
        status,
        category: [
          {
            coding: [
              {
                system:
                  'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'laboratory',
              },
            ],
          },
        ],
        code: { coding: [{ system: 'http://loinc.org', code: '1558-6' }] },
        subject: { reference: `Patient/${patientId}` },
        effectiveDateTime: '2026-12-10T03:00:00Z',
        valueQuantity: { value, unit: 'mg/dL' },
      });
    await prisma.observation.createMany({
      data: [
        result(rahim, 108, 'final'),
        result(rahim, 999, 'preliminary'),
        result(ayesha, 90, 'final'),
      ],
    });
  });

  beforeEach(() => {
    findTrend.mockReset().mockResolvedValue({ direction: 'unknown' });
  });

  afterAll(async () => {
    const patients = [rahim, ayesha];
    await prisma.observation.deleteMany({
      where: { patientId: { in: patients } },
    });
    await prisma.patient.deleteMany({ where: { id: { in: patients } } });
    await app.close();
  });

  /** The values that would be sent to FastAPI. */
  const valuesSent = () =>
    (findTrend.mock.calls[0][1] as { valueQuantity: { value: number } }[]).map(
      (reading) => reading.valueQuantity.value,
    );

  it('a patient gets their own final results', async () => {
    const asRahim = await loginAs(app, 'patient', { patientId: rahim });
    const res = await asRahim.get(URL).expect(200);
    expect(res.body).toEqual({ direction: 'unknown' });
    expect(valuesSent()).toEqual([108]);
  });

  it("asking for someone else's gives nothing", async () => {
    const asRahim = await loginAs(app, 'patient', { patientId: rahim });
    await asRahim.get(`${URL}&patient=${ayesha}`).expect(200);
    expect(valuesSent()).toEqual([]);
  });

  it('an admin must name a patient', async () => {
    const asAdmin = await loginAs(app, 'admin');
    await asAdmin.get(URL).expect(400);
    await asAdmin.get(`${URL}&patient=${ayesha}`).expect(200);
    expect(valuesSent()).toEqual([90]);
  });

  it('401 without a token, 503 when FastAPI is down', async () => {
    await request(app.getHttpServer()).get(URL).expect(401);

    findTrend.mockRejectedValue(new InsightsUnavailableError('down'));
    const asRahim = await loginAs(app, 'patient', { patientId: rahim });
    await asRahim.get(URL).expect(503);
  });
});
