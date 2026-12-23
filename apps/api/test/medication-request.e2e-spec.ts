import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toEncounterData } from './../src/fhir/encounter/encounter.mapper.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { REMINDERS_QUEUE } from './../src/reminders/reminder-queue.js';
import { RemindersService } from './../src/reminders/reminders.service.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres and Redis running. Rahim visited Nusrat and Tanvir, Ayesha only
// Tanvir. Prescriptions are deleted after every test, the rest at the end.
describe('MedicationRequests (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rahim: string;
  let ayesha: string;
  let nusrat: string;
  let tanvir: string;
  let farzana: string;
  let rahimVisit: string;
  let ayeshaVisit: string;
  let asRahim: Api;
  let asAyesha: Api;
  let asNusrat: Api;
  let asTanvir: Api;
  let asFarzana: Api;
  let asAdmin: Api;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const patient = async (family: string) =>
      (
        await prisma.patient.create({
          data: toPatientData({ resourceType: 'Patient', name: [{ family }] }),
        })
      ).id;
    const doctor = async (family: string) =>
      (
        await prisma.practitioner.create({
          data: toPractitionerData({
            resourceType: 'Practitioner',
            name: [{ family }],
          }),
        })
      ).id;
    const visit = async (patientId: string, doctorId: string) =>
      (
        await prisma.encounter.create({
          data: toEncounterData({
            resourceType: 'Encounter',
            status: 'in-progress',
            class: { code: 'AMB' },
            subject: { reference: `Patient/${patientId}` },
            participant: [
              { individual: { reference: `Practitioner/${doctorId}` } },
            ],
            period: { start: '2035-03-05T04:05:00Z' },
          }),
        })
      ).id;

    rahim = await patient('E2erxrahim');
    ayesha = await patient('E2erxayesha');
    nusrat = await doctor('E2erxnusrat');
    tanvir = await doctor('E2erxtanvir');
    farzana = await doctor('E2erxfarzana');
    rahimVisit = await visit(rahim, nusrat);
    await visit(rahim, tanvir);
    ayeshaVisit = await visit(ayesha, tanvir);

    asRahim = await loginAs(app, 'patient', { patientId: rahim });
    asAyesha = await loginAs(app, 'patient', { patientId: ayesha });
    asNusrat = await loginAs(app, 'practitioner', { practitionerId: nusrat });
    asTanvir = await loginAs(app, 'practitioner', { practitionerId: tanvir });
    asFarzana = await loginAs(app, 'practitioner', { practitionerId: farzana });
    asAdmin = await loginAs(app, 'admin');
  });

  afterEach(async () => {
    await prisma.medicationRequest.deleteMany({
      where: { patientId: { in: [rahim, ayesha] } },
    });
  });

  afterAll(async () => {
    const patients = [rahim, ayesha];
    await prisma.encounter.deleteMany({
      where: { patientId: { in: patients } },
    });
    await prisma.patient.deleteMany({ where: { id: { in: patients } } });
    await prisma.practitioner.deleteMany({
      where: { id: { in: [nusrat, tanvir, farzana] } },
    });
    await app.close();
  });

  const prescription = (patient: string, doctor: string, change = {}) => ({
    resourceType: 'MedicationRequest',
    status: 'active',
    intent: 'order',
    medicationCodeableConcept: { text: 'Amoxicillin 500 mg capsule' },
    subject: { reference: `Patient/${patient}` },
    requester: { reference: `Practitioner/${doctor}` },
    authoredOn: '2035-03-05T04:15:00Z',
    dosageInstruction: [
      {
        text: '1 capsule twice a day for 7 days',
        timing: {
          repeat: {
            frequency: 2,
            period: 1,
            periodUnit: 'd',
            timeOfDay: ['08:00:00', '20:00:00'],
            boundsPeriod: { start: '2035-03-05', end: '2035-03-11' },
          },
        },
      },
    ],
    ...change,
  });
  const inVisit = (id: string) => ({
    encounter: { reference: `Encounter/${id}` },
  });

  const prescribe = (api: Api, body: object) =>
    api
      .post('/fhir/MedicationRequest')
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));
  const put = (api: Api, id: string, body: object) =>
    api
      .put(`/fhir/MedicationRequest/${id}`)
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));

  it('a doctor prescribes: 201, Location, readable by the right people', async () => {
    const body = prescription(rahim, nusrat, inVisit(rahimVisit));
    const res = await prescribe(asNusrat, body)
      .expect(201)
      .expect('Content-Type', FHIR_JSON);

    expect(res.body).toMatchObject({ ...body, meta: { versionId: '1' } });
    expect(res.headers.location).toBe(
      `http://localhost:3001/fhir/MedicationRequest/${res.body.id}/_history/1`,
    );
    const path = `/fhir/MedicationRequest/${res.body.id}`;
    // Tanvir didn't write it, but Rahim is their patient too.
    for (const api of [asNusrat, asTanvir, asRahim, asAdmin]) {
      expect((await api.get(path).expect(200)).body).toEqual(res.body);
    }
    await asAyesha.get(path).expect(404);
    await asFarzana.get(path).expect(404);
  });

  it('several prescriptions in one visit', async () => {
    const body = prescription(rahim, nusrat, inVisit(rahimVisit));
    await prescribe(asNusrat, body).expect(201);
    await prescribe(asNusrat, body).expect(201);
  });

  it("403 for someone else's or an unknown patient, or another name", async () => {
    await prescribe(asNusrat, prescription(ayesha, nusrat)).expect(403);
    await prescribe(asNusrat, prescription(UNKNOWN_ID, nusrat)).expect(403);
    await prescribe(asNusrat, prescription(rahim, tanvir)).expect(403);
    await prescribe(asRahim, prescription(rahim, nusrat)).expect(403);
  });

  it("400 for another patient's visit, an unknown person or a bad timing", async () => {
    await prescribe(
      asNusrat,
      prescription(rahim, nusrat, inVisit(ayeshaVisit)),
    ).expect(400);
    const res = await prescribe(
      asAdmin,
      prescription(UNKNOWN_ID, nusrat),
    ).expect(400);
    expect(res.body.issue[0].diagnostics).toBe(
      `subject: Patient/${UNKNOWN_ID} does not exist`,
    );
    await prescribe(asAdmin, prescription(rahim, UNKNOWN_ID)).expect(400);

    const bad = prescription(rahim, nusrat);
    bad.dosageInstruction[0].timing.repeat.timeOfDay = ['08:00:00'];
    await prescribe(asNusrat, bad).expect(400);
  });

  it('PUT: the doctor stops it, and it stays stopped', async () => {
    const { body } = await prescribe(asNusrat, prescription(rahim, nusrat));
    const id = body.id as string;

    const res = await put(asNusrat, id, { ...body, status: 'stopped' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'stopped',
      meta: { versionId: '2' },
    });
    await put(asNusrat, id, body as object).expect(400);
  });

  it('PUT: 403 for a doctor who can only read it, 404 for one who cannot', async () => {
    const { body } = await prescribe(asNusrat, prescription(rahim, nusrat));
    const id = body.id as string;
    const stop = { ...body, status: 'stopped' };

    await put(asTanvir, id, stop).expect(403);
    await put(asFarzana, id, stop).expect(404);
    await put(asRahim, id, stop).expect(403);
    await put(asNusrat, id, { ...stop, id: UNKNOWN_ID }).expect(400);
    await put(asAdmin, id, stop).expect(200);
  });

  it('reminders: made with the prescription, sent once, gone when stopped', async () => {
    const { body } = await prescribe(asNusrat, prescription(rahim, nusrat));
    const id = body.id as string;
    const count = (where = {}) =>
      prisma.doseReminder.count({
        where: { medicationRequestId: id, ...where },
      });
    // Twice a day for 7 days.
    expect(await count({ sentAt: null })).toBe(14);

    // 08:05 in Dhaka on the first day. In 2035, so only our own rows are due.
    const reminders = app.get(RemindersService);
    const now = new Date('2035-03-05T02:05:00Z');
    const due = await prisma.doseReminder.findFirstOrThrow({
      where: { medicationRequestId: id },
      orderBy: { dueAt: 'asc' },
    });
    expect(await reminders.queueDue(now)).toBe(1);

    // The job really is in Redis. No worker runs in tests, so take it out here.
    const queue = app.get<Queue>(getQueueToken(REMINDERS_QUEUE));
    const jobId = `dose-${due.id}`;
    expect((await queue.getJob(jobId))?.data).toEqual({
      kind: 'dose',
      reminderId: due.id,
    });
    await queue.remove(jobId);

    expect(await reminders.send(due.id, now)).toBe(true);
    expect(await reminders.send(due.id, now)).toBe(false);
    expect(await reminders.queueDue(now)).toBe(0);

    await put(asNusrat, id, { ...body, status: 'stopped' }).expect(200);
    // Only the sent one is left, as a record.
    expect(await count()).toBe(1);
    expect(await count({ sentAt: now })).toBe(1);
  });

  describe('GET /fhir/MedicationRequest?search', () => {
    let older: string; // Rahim, by Nusrat, 5 March, active
    let newer: string; // Rahim, by Tanvir, 6 March, stopped
    let other: string; // Ayesha, by Tanvir, 5 March, active

    beforeEach(async () => {
      const add = async (api: Api, body: object) =>
        (await prescribe(api, body).expect(201)).body as { id: string };
      older = (await add(asNusrat, prescription(rahim, nusrat))).id;
      const second = await add(
        asTanvir,
        prescription(rahim, tanvir, { authoredOn: '2035-03-06T04:15:00Z' }),
      );
      newer = second.id;
      await put(asTanvir, newer, { ...second, status: 'stopped' }).expect(200);
      other = (await add(asTanvir, prescription(ayesha, tanvir))).id;
    });

    async function ids(api: Api, query: string): Promise<string[]> {
      const res = await api.get(`/fhir/MedicationRequest?${query}`).expect(200);
      const entries = res.body.entry as { resource: { id: string } }[];
      expect(res.body.total).toBe(entries.length);
      return entries.map((entry) => entry.resource.id);
    }

    it('newest first; doctors see all of their own patients', async () => {
      expect(await ids(asRahim, '')).toEqual([newer, older]);
      expect(await ids(asAyesha, '')).toEqual([other]);
      expect(await ids(asNusrat, '')).toEqual([newer, older]);
      expect((await ids(asTanvir, '')).sort()).toEqual(
        [older, newer, other].sort(),
      );
      expect(await ids(asFarzana, '')).toEqual([]);
    });

    it('filters, and never shows more than you may see', async () => {
      expect(await ids(asRahim, 'status=active')).toEqual([older]);
      expect(await ids(asRahim, `requester=${tanvir}`)).toEqual([newer]);
      expect(await ids(asAdmin, `patient=Patient/${rahim}`)).toEqual([
        newer,
        older,
      ]);
      expect(await ids(asNusrat, `patient=${ayesha}`)).toEqual([]);
      expect(await ids(asAyesha, `_id=${older}`)).toEqual([]);
    });

    it('pages with a next link; 400 for a bad value', async () => {
      const res = await asRahim
        .get('/fhir/MedicationRequest?_count=1')
        .expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.link[1]).toEqual({
        relation: 'next',
        url: 'http://localhost:3001/fhir/MedicationRequest?_count=1&_offset=1',
      });
      await asRahim.get('/fhir/MedicationRequest?status=booked').expect(400);
    });
  });

  it('a doctor keeps seeing what they wrote after losing the patient', async () => {
    // Farzana never saw Rahim; an admin wrote it in her name.
    const { body } = await prescribe(
      asAdmin,
      prescription(rahim, farzana),
    ).expect(201);
    await asFarzana.get(`/fhir/MedicationRequest/${body.id}`).expect(200);
    await asFarzana.get(`/fhir/Patient/${rahim}`).expect(404);
  });
});
