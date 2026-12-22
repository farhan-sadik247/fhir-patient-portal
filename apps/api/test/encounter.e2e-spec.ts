import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toAppointmentData } from './../src/fhir/appointment/appointment.mapper.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres running. The people are made once; encounters and
// appointments are deleted after every test, the people at the end.
describe('Encounters (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let rahim: string;
  let ayesha: string;
  let nusrat: string;
  let tanvir: string;
  let asRahim: Api;
  let asAyesha: Api;
  let asNusrat: Api;
  let asTanvir: Api;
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
    rahim = await patient('E2eencrahim');
    ayesha = await patient('E2eencayesha');
    nusrat = await doctor('E2eencnusrat');
    tanvir = await doctor('E2eenctanvir');

    asRahim = await loginAs(app, 'patient', { patientId: rahim });
    asAyesha = await loginAs(app, 'patient', { patientId: ayesha });
    asNusrat = await loginAs(app, 'practitioner', { practitionerId: nusrat });
    asTanvir = await loginAs(app, 'practitioner', { practitionerId: tanvir });
    asAdmin = await loginAs(app, 'admin');
  });

  afterEach(async () => {
    const ours = { practitionerId: { in: [nusrat, tanvir] } };
    // Encounters first: they point to appointments (onDelete: Restrict).
    await prisma.encounter.deleteMany({ where: ours });
    await prisma.appointment.deleteMany({ where: ours });
  });

  afterAll(async () => {
    await prisma.patient.deleteMany({ where: { id: { in: [rahim, ayesha] } } });
    await prisma.practitioner.deleteMany({
      where: { id: { in: [nusrat, tanvir] } },
    });
    await app.close();
  });

  /** A visit that has started. No appointment = walk-in. */
  const visit = (patient: string, doctor: string, appointment?: string) => ({
    resourceType: 'Encounter',
    status: 'in-progress',
    class: { code: 'AMB' },
    subject: { reference: `Patient/${patient}` },
    participant: [{ individual: { reference: `Practitioner/${doctor}` } }],
    period: { start: '2035-03-05T04:05:00Z' },
    ...(appointment && {
      appointment: [{ reference: `Appointment/${appointment}` }],
    }),
  });

  const record = (api: Api, body: object) =>
    api
      .post('/fhir/Encounter')
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));

  /** An appointment row, straight into the database. */
  async function appointment(patient: string, doctor: string): Promise<string> {
    const row = await prisma.appointment.create({
      data: toAppointmentData({
        resourceType: 'Appointment',
        status: 'booked',
        start: '2035-03-05T04:00:00Z',
        end: '2035-03-05T04:20:00Z',
        participant: [
          { actor: { reference: `Patient/${patient}` }, status: 'accepted' },
          {
            actor: { reference: `Practitioner/${doctor}` },
            status: 'accepted',
          },
        ],
      }),
    });
    return row.id;
  }

  it('a doctor records a visit: 201, Location, readable by both', async () => {
    const body = visit(rahim, nusrat, await appointment(rahim, nusrat));
    const res = await record(asNusrat, body)
      .expect(201)
      .expect('Content-Type', FHIR_JSON);

    expect(res.body).toMatchObject({ ...body, meta: { versionId: '1' } });
    expect(res.headers.location).toBe(
      `http://localhost:3001/fhir/Encounter/${res.body.id}/_history/1`,
    );
    const path = `/fhir/Encounter/${res.body.id}`;
    for (const api of [asNusrat, asRahim, asAdmin]) {
      expect((await api.get(path).expect(200)).body).toEqual(res.body);
    }
    await asAyesha.get(path).expect(404);
    await asTanvir.get(path).expect(404);
  });

  it('walk-ins need no appointment, and there can be several', async () => {
    await record(asNusrat, visit(rahim, nusrat)).expect(201);
    await record(asNusrat, visit(rahim, nusrat)).expect(201);
  });

  it('409 for a second encounter of one appointment', async () => {
    const body = visit(rahim, nusrat, await appointment(rahim, nusrat));
    await record(asNusrat, body).expect(201);
    const res = await record(asNusrat, body).expect(409);
    expect(res.body.issue[0].diagnostics).toBe(
      'This appointment already has an encounter',
    );
  });

  it("400 for another patient's, another doctor's or an unknown appointment", async () => {
    const theirs = await appointment(ayesha, nusrat);
    await record(asNusrat, visit(rahim, nusrat, theirs)).expect(400);
    await record(asTanvir, visit(ayesha, tanvir, theirs)).expect(400);
    await record(asNusrat, visit(rahim, nusrat, UNKNOWN_ID)).expect(400);
  });

  it('400 for an unknown person or an invalid body', async () => {
    const res = await record(asNusrat, visit(UNKNOWN_ID, nusrat)).expect(400);
    expect(res.body.issue[0].diagnostics).toBe(
      `subject: Patient/${UNKNOWN_ID} does not exist`,
    );
    await record(asAdmin, visit(rahim, UNKNOWN_ID)).expect(400);
    await record(asNusrat, {
      ...visit(rahim, nusrat),
      period: undefined,
    }).expect(400);
  });

  describe('finishing a visit', () => {
    const finish = (body: object) => ({
      ...body,
      status: 'finished',
      period: { start: '2035-03-05T04:05:00Z', end: '2035-03-05T04:23:00Z' },
    });
    const put = (api: Api, id: string, body: object) =>
      api
        .put(`/fhir/Encounter/${id}`)
        .set('Content-Type', 'application/fhir+json')
        .send(JSON.stringify(body));

    it('PUT finished: the appointment becomes fulfilled; no reopening', async () => {
      const apptId = await appointment(rahim, nusrat);
      const started = await record(asNusrat, visit(rahim, nusrat, apptId));
      const id = started.body.id as string;

      const res = await put(asNusrat, id, finish(started.body)).expect(200);
      expect(res.body).toMatchObject({
        status: 'finished',
        meta: { versionId: '2' },
      });
      // Read through the API: shows the JSON. The search uses the column.
      const appt = await asRahim.get(`/fhir/Appointment/${apptId}`);
      expect(appt.body).toMatchObject({
        status: 'fulfilled',
        meta: { versionId: '2' },
      });
      const found = await asRahim.get('/fhir/Appointment?status=fulfilled');
      expect(found.body.total).toBe(1);

      await put(asNusrat, id, started.body as object).expect(400);
    });

    it('POST already finished: fulfilled too', async () => {
      const apptId = await appointment(rahim, nusrat);
      await record(asNusrat, finish(visit(rahim, nusrat, apptId))).expect(201);
      const appt = await asRahim.get(`/fhir/Appointment/${apptId}`);
      expect(appt.body.status).toBe('fulfilled');
    });

    it.each(['cancelled', 'noshow'])(
      '409 when the appointment is %s, and nothing is saved',
      async (status) => {
        const apptId = await appointment(rahim, nusrat);
        const started = await record(asNusrat, visit(rahim, nusrat, apptId));
        const path = `/fhir/Encounter/${started.body.id}`;
        await prisma.appointment.update({
          where: { id: apptId },
          data: { status },
        });

        await put(
          asNusrat,
          started.body.id as string,
          finish(started.body),
        ).expect(409);
        // The encounter was written first, then rolled back.
        expect((await asNusrat.get(path)).body).toEqual(started.body);

        await prisma.encounter.deleteMany({ where: { appointmentId: apptId } });
        await record(asNusrat, finish(visit(rahim, nusrat, apptId))).expect(
          409,
        );
        expect(
          await prisma.encounter.count({ where: { appointmentId: apptId } }),
        ).toBe(0);
      },
    );

    it('404 for another doctor, 403 for the patient, 400 for a wrong id', async () => {
      const { body } = await record(asNusrat, visit(rahim, nusrat));
      const id = body.id as string;
      await put(asTanvir, id, finish(body)).expect(404);
      await put(asRahim, id, finish(body)).expect(403);
      await put(asNusrat, id, { ...body, id: UNKNOWN_ID }).expect(400);
    });
  });

  describe('GET /fhir/Encounter?search', () => {
    let older: string; //   Rahim + Nusrat, 5 March, in-progress
    let newer: string; //   Rahim + Tanvir, 6 March, finished
    let planned: string; // Rahim + Nusrat, no start yet
    let other: string; //   Ayesha + Nusrat, 5 March

    beforeEach(async () => {
      const add = async (api: Api, body: object) =>
        (await record(api, body).expect(201)).body.id as string;
      older = await add(asNusrat, visit(rahim, nusrat));
      planned = await add(asNusrat, {
        ...visit(rahim, nusrat),
        status: 'planned',
        period: undefined,
      });
      newer = await add(asTanvir, {
        ...visit(rahim, tanvir),
        status: 'finished',
        period: { start: '2035-03-06T04:00:00Z', end: '2035-03-06T04:20:00Z' },
      });
      other = await add(asNusrat, visit(ayesha, nusrat));
    });

    async function ids(api: Api, query: string): Promise<string[]> {
      const res = await api.get(`/fhir/Encounter?${query}`).expect(200);
      const entries = res.body.entry as { resource: { id: string } }[];
      expect(res.body.total).toBe(entries.length);
      return entries.map((entry) => entry.resource.id);
    }

    it('only your own: not started first, then newest first', async () => {
      expect(await ids(asRahim, '')).toEqual([planned, newer, older]);
      expect(await ids(asAyesha, '')).toEqual([other]);
      expect(await ids(asTanvir, '')).toEqual([newer]);
      expect((await ids(asNusrat, '')).sort()).toEqual(
        [planned, older, other].sort(),
      );
    });

    it("asking for someone else's gives nothing", async () => {
      expect(await ids(asAyesha, `patient=${rahim}`)).toEqual([]);
      expect(await ids(asAyesha, `_id=${older}`)).toEqual([]);
      expect(await ids(asTanvir, `practitioner=${nusrat}`)).toEqual([]);
    });

    it('filters by patient, practitioner, date and status', async () => {
      expect(await ids(asAdmin, `patient=Patient/${rahim}`)).toEqual([
        planned,
        newer,
        older,
      ]);
      expect(await ids(asRahim, `practitioner=${tanvir}`)).toEqual([newer]);
      expect(await ids(asRahim, 'status=planned,finished')).toEqual([
        planned,
        newer,
      ]);
      // A visit without a start never matches a date.
      expect(await ids(asRahim, 'date=ge2035-03-05')).toEqual([newer, older]);
      expect(await ids(asRahim, 'date=ge2035-03-05&date=lt2035-03-06')).toEqual(
        [older],
      );
    });

    it('pages with a next link; 400 for a bad value', async () => {
      const res = await asRahim.get('/fhir/Encounter?_count=2').expect(200);
      expect(res.body.total).toBe(3);
      expect(res.body.link[1]).toEqual({
        relation: 'next',
        url: 'http://localhost:3001/fhir/Encounter?_count=2&_offset=2',
      });
      await asRahim.get('/fhir/Encounter?status=booked').expect(400);
    });
  });

  it("403 for a patient, and for another doctor's visit", async () => {
    await record(asRahim, visit(rahim, nusrat)).expect(403);
    await record(asTanvir, visit(rahim, nusrat)).expect(403);
  });
});
