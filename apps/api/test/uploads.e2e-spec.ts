import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { Env } from './../src/config/env.schema.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { InsightsClient } from './../src/insights/insights.client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { FileStorage } from './../src/uploads/file-storage.js';
import { LAB_REPORT_QUEUE } from './../src/uploads/lab-report-queue.js';
import { MAX_FILE_BYTES } from './../src/uploads/uploads.controller.js';
import { UploadsService } from './../src/uploads/uploads.service.js';
import { loginAs } from './auth-helper.js';

const URL = '/api/uploads/lab-report';
const PDF = Buffer.from('%PDF-1.7 fake');

const draft = {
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
  effectiveDateTime: '2026-12-10',
  valueQuantity: { value: 12.4, unit: 'g/dL' },
};

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres and Redis, but not FastAPI: its client is replaced. Files go
// to a temporary folder. The worker is off, so the test calls parse() itself.
describe('Uploads (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let queue: Queue;
  let folder: string;
  let rahim: string;
  let ayesha: string;
  let asRahim: Api;
  let asAyesha: Api;
  const parseLabReport = vi.fn();

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'portal-uploads-'));
    const config = { get: () => folder };
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(InsightsClient)
      .useValue({ parseLabReport })
      .overrideProvider(FileStorage)
      .useValue(new FileStorage(config as unknown as ConfigService<Env, true>))
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    queue = app.get<Queue>(getQueueToken(LAB_REPORT_QUEUE));

    const patient = async (family: string) =>
      (
        await prisma.patient.create({
          data: toPatientData({ resourceType: 'Patient', name: [{ family }] }),
        })
      ).id;
    rahim = await patient('E2euprahim');
    ayesha = await patient('E2eupayesha');
    asRahim = await loginAs(app, 'patient', { patientId: rahim });
    asAyesha = await loginAs(app, 'patient', { patientId: ayesha });
  });

  afterEach(async () => {
    const mine = { patientId: { in: [rahim, ayesha] } };
    const uploads = await prisma.uploadJob.findMany({ where: mine });
    for (const { id } of uploads) {
      await queue.remove(`upload-${id}`);
    }
    // Results first: they point to their upload (onDelete: Restrict).
    await prisma.observation.deleteMany({ where: mine });
    await prisma.uploadJob.deleteMany({ where: mine });
  });

  afterAll(async () => {
    await prisma.patient.deleteMany({ where: { id: { in: [rahim, ayesha] } } });
    await rm(folder, { recursive: true, force: true });
    await app.close();
  });

  const upload = (api: Api, content = PDF, sampleDate = '2026-12-01') =>
    api
      .post(URL)
      .field('sampleDate', sampleDate)
      .attach('file', content, '../../evil.pdf');

  it('upload → queue → read → results to review', async () => {
    const accepted = await upload(asRahim).expect(202);
    const id = accepted.body.id as string;
    expect(accepted.body).toMatchObject({
      status: 'pending',
      sampleDate: '2026-12-01',
      observations: [],
    });
    // Stored under our name, not under the one that was sent.
    expect(await readdir(folder)).toContain(`${id}.pdf`);
    expect((await queue.getJob(`upload-${id}`))?.data).toEqual({
      uploadId: id,
    });

    parseLabReport.mockResolvedValue({
      observations: [draft],
      unmatched: ['WBC 7.2 10^3/uL'],
    });
    await app.get(UploadsService).parse(id);
    expect(parseLabReport).toHaveBeenCalledWith(PDF, rahim);

    const res = await asRahim.get(`/api/uploads/${id}`).expect(200);
    expect(res.body).toMatchObject({
      status: 'needs_review',
      unmatched: ['WBC 7.2 10^3/uL'],
      observations: [
        {
          resourceType: 'Observation',
          status: 'preliminary',
          subject: { reference: `Patient/${rahim}` },
          effectiveDateTime: '2026-12-09T18:00:00.000Z',
        },
      ],
    });

    // Running the job again changes nothing.
    await app.get(UploadsService).parse(id);
    expect(await prisma.observation.count({ where: { uploadJobId: id } })).toBe(
      1,
    );

    // Also visible as an ordinary FHIR result.
    const found = await asRahim.get('/fhir/Observation?status=preliminary');
    expect(found.body.total).toBe(1);
  });

  it('confirm: correct → final, the other → cancelled, only once', async () => {
    const { body } = await upload(asRahim).expect(202);
    const url = `/api/uploads/${body.id}`;
    // Nothing to check yet.
    await asRahim
      .post(`${url}/confirm`)
      .send({ observationIds: [] })
      .expect(409);

    parseLabReport.mockResolvedValue({
      observations: [draft, { ...draft, effectiveDateTime: '2026-12-11' }],
      unmatched: [],
    });
    await app.get(UploadsService).parse(body.id as string);
    const review = await asRahim.get(url).expect(200);
    const [newer, older] = (review.body.observations as { id: string }[]).map(
      (o) => o.id,
    );
    const send = (api: Api, observationIds: unknown) =>
      api.post(`${url}/confirm`).send({ observationIds });

    await send(asAyesha, [newer]).expect(404);
    await send(asRahim, 'all').expect(400);
    // An unknown id: 400, and the claim is rolled back.
    await send(asRahim, [newer, rahim]).expect(400);
    expect((await asRahim.get(url)).body.status).toBe('needs_review');

    const confirmed = await send(asRahim, [newer]).expect(200);
    expect(confirmed.body).toMatchObject({
      status: 'confirmed',
      observations: [
        { id: newer, status: 'final', meta: { versionId: '2' } },
        { id: older, status: 'cancelled', meta: { versionId: '2' } },
      ],
    });
    await send(asRahim, [older]).expect(409);

    // The search column was changed too, not only the JSON.
    const final = await asRahim.get('/fhir/Observation?status=final');
    expect(final.body.total).toBe(1);
  });

  it('lists only your own uploads, newest first', async () => {
    const first = (await upload(asRahim).expect(202)).body.id as string;
    const second = (await upload(asRahim).expect(202)).body.id as string;
    await upload(asAyesha).expect(202);

    const { body } = await asRahim.get('/api/uploads').expect(200);
    expect((body as { id: string }[]).map(({ id }) => id)).toEqual([
      second,
      first,
    ]);
    expect(body[0]).toMatchObject({
      status: 'pending',
      sampleDate: '2026-12-01',
    });
    expect(body[0]).not.toHaveProperty('observations');
  });

  it("someone else's upload is a 404", async () => {
    const { body } = await upload(asRahim).expect(202);
    await asAyesha.get(`/api/uploads/${body.id}`).expect(404);
  });

  it('only patients: 401 without a token, 403 for other roles', async () => {
    await request(app.getHttpServer()).post(URL).expect(401);
    const asAdmin = await loginAs(app, 'admin');
    await asAdmin.post(URL).expect(403);
  });

  it('refuses a bad file or date, and stores nothing', async () => {
    const before = await readdir(folder);

    await asRahim.post(URL).field('sampleDate', '2026-12-01').expect(400);
    await asRahim.post(URL).attach('file', PDF, 'report.pdf').expect(400);
    await upload(asRahim, PDF, '2999-01-01').expect(400);
    await upload(asRahim, Buffer.from('hello')).expect(415);
    const tooLarge = Buffer.concat([PDF, Buffer.alloc(MAX_FILE_BYTES)]);
    await upload(asRahim, tooLarge).expect(413);

    expect(await readdir(folder)).toEqual(before);
    expect(await prisma.uploadJob.count({ where: { patientId: rahim } })).toBe(
      0,
    );
  });
});
