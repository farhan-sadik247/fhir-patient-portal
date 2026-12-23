import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { AppointmentRemindersService } from './../src/reminders/appointment-reminders.service.js';
import { REMINDERS_QUEUE } from './../src/reminders/reminder-queue.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres and Redis running. Two patients and two doctors are made once; the
// appointments are deleted after every test, the people at the end.
describe('Appointments and slots (e2e)', () => {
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
    rahim = await patient('E2eapptrahim');
    ayesha = await patient('E2eapptayesha');
    nusrat = await doctor('E2eapptnusrat');
    tanvir = await doctor('E2eappttanvir');

    asRahim = await loginAs(app, 'patient', { patientId: rahim });
    asAyesha = await loginAs(app, 'patient', { patientId: ayesha });
    asNusrat = await loginAs(app, 'practitioner', { practitionerId: nusrat });
    asTanvir = await loginAs(app, 'practitioner', { practitionerId: tanvir });
    asAdmin = await loginAs(app, 'admin');
  });

  afterEach(async () => {
    await prisma.appointment.deleteMany({
      where: { practitionerId: { in: [nusrat, tanvir] } },
    });
  });

  afterAll(async () => {
    await prisma.patient.deleteMany({ where: { id: { in: [rahim, ayesha] } } });
    await prisma.practitioner.deleteMany({
      where: { id: { in: [nusrat, tanvir] } },
    });
    await app.close();
  });

  /** An appointment on 5 March 2035, times in UTC. */
  const appointment = (
    patient: string,
    doctor: string,
    start = '04:00',
    end = '04:20',
  ) => ({
    resourceType: 'Appointment',
    status: 'booked',
    start: `2035-03-05T${start}:00Z`,
    end: `2035-03-05T${end}:00Z`,
    participant: [
      { actor: { reference: `Patient/${patient}` }, status: 'accepted' },
      { actor: { reference: `Practitioner/${doctor}` }, status: 'accepted' },
    ],
  });

  const book = (api: Api, body: object) =>
    api
      .post('/fhir/Appointment')
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));

  /** Books and returns the new id. */
  async function booked(api: Api, body: object): Promise<string> {
    const res = await book(api, body).expect(201);
    return res.body.id as string;
  }

  describe('POST /fhir/Appointment', () => {
    it('a patient books for themself: 201, Location, readable after', async () => {
      const body = appointment(rahim, nusrat);
      const res = await book(asRahim, body)
        .expect(201)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body).toMatchObject({ ...body, meta: { versionId: '1' } });
      expect(res.headers.location).toBe(
        `http://localhost:3001/fhir/Appointment/${res.body.id}/_history/1`,
      );
      const read = await asRahim
        .get(`/fhir/Appointment/${res.body.id}`)
        .expect(200);
      expect(read.body).toEqual(res.body);
    });

    it('409 for an overlap, whoever asks', async () => {
      await booked(asRahim, appointment(rahim, nusrat));

      const res = await book(asAyesha, appointment(ayesha, nusrat))
        .expect(409)
        .expect('Content-Type', FHIR_JSON);
      expect(res.body).toEqual({
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'error',
            code: 'conflict',
            diagnostics:
              'The practitioner already has an appointment at this time',
          },
        ],
      });
      // Partly over it. Only an admin can ask for a time like this.
      await book(asAdmin, appointment(ayesha, nusrat, '04:10', '04:30')).expect(
        409,
      );
    });

    it('patients book slots only, admins any time', async () => {
      const long = appointment(rahim, nusrat, '04:00', '05:00');
      const res = await book(asRahim, long).expect(400);
      expect(res.body.issue[0].diagnostics).toBe(
        `start: must be a slot from GET /api/practitioners/${nusrat}/slots, with its end`,
      );
      await book(asRahim, appointment(rahim, nusrat, '21:00', '21:20')).expect(
        400,
      );
      await book(asAdmin, long).expect(201);
    });

    it('no conflict right after, with another doctor, or once cancelled', async () => {
      const id = await booked(asRahim, appointment(rahim, nusrat));
      await booked(asAyesha, appointment(ayesha, nusrat, '04:20', '04:40'));
      await booked(asAyesha, appointment(ayesha, tanvir));

      await prisma.appointment.update({
        where: { id },
        data: { status: 'cancelled' },
      });
      await booked(asAyesha, appointment(ayesha, nusrat));
    });

    it('ten requests at once for one slot: exactly one wins', async () => {
      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          book(asAdmin, appointment(rahim, nusrat)),
        ),
      );
      const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, ...Array<number>(9).fill(409)]);
    });

    it('403 for another patient, and for a doctor', async () => {
      await book(asAyesha, appointment(rahim, nusrat)).expect(403);
      await book(asNusrat, appointment(rahim, nusrat)).expect(403);
    });

    it('400 for a person who does not exist', async () => {
      const noDoctor = await book(
        asRahim,
        appointment(rahim, UNKNOWN_ID),
      ).expect(400);
      expect(noDoctor.body.issue[0].diagnostics).toBe(
        `participant: Practitioner/${UNKNOWN_ID} does not exist`,
      );
      const noPatient = await book(
        asAdmin,
        appointment(UNKNOWN_ID, nusrat),
      ).expect(400);
      expect(noPatient.body.issue[0].diagnostics).toBe(
        `participant: Patient/${UNKNOWN_ID} does not exist`,
      );
    });

    it('400 for an invalid body, one issue per problem', async () => {
      const res = await book(asRahim, {
        ...appointment(rahim, nusrat),
        start: 'tomorrow',
        participant: [],
      }).expect(400);

      expect(
        (res.body.issue as { diagnostics: string }[]).map(
          (issue) => issue.diagnostics.split(':')[0],
        ),
      ).toEqual(['start', 'participant', 'participant']);
    });

    it('401 without a token', async () => {
      await request(app.getHttpServer()).post('/fhir/Appointment').expect(401);
    });
  });

  describe('GET /fhir/Appointment/:id', () => {
    it('200 for both participants and an admin; 404 for anyone else', async () => {
      const id = await booked(asRahim, appointment(rahim, nusrat));
      const path = `/fhir/Appointment/${id}`;

      await asRahim.get(path).expect(200);
      await asNusrat.get(path).expect(200);
      await asAdmin.get(path).expect(200);

      const hidden = await asAyesha.get(path).expect(404);
      await asTanvir.get(path).expect(404);
      // The same answer as for an id that doesn't exist.
      const missing = await asAyesha
        .get(`/fhir/Appointment/${UNKNOWN_ID}`)
        .expect(404);
      expect(JSON.stringify(hidden.body).replace(id, UNKNOWN_ID)).toBe(
        JSON.stringify(missing.body),
      );
    });

    it('400 for an id that is not a UUID', async () => {
      await asRahim.get('/fhir/Appointment/xyz').expect(400);
    });
  });

  describe('GET /fhir/Appointment?search', () => {
    let early: string; // Rahim + Nusrat
    let late: string; //  Rahim + Tanvir
    let other: string; // Ayesha + Nusrat

    beforeEach(async () => {
      late = await booked(
        asRahim,
        appointment(rahim, tanvir, '06:00', '06:20'),
      );
      early = await booked(asRahim, appointment(rahim, nusrat));
      other = await booked(
        asAyesha,
        appointment(ayesha, nusrat, '05:00', '05:20'),
      );
    });

    async function ids(api: Api, query: string): Promise<string[]> {
      const res = await api.get(`/fhir/Appointment?${query}`).expect(200);
      const entries = res.body.entry as { resource: { id: string } }[];
      expect(res.body.total).toBe(entries.length);
      return entries.map((entry) => entry.resource.id);
    }

    it('patients and doctors get only their own, earliest first', async () => {
      expect(await ids(asRahim, '')).toEqual([early, late]);
      expect(await ids(asAyesha, '')).toEqual([other]);
      expect(await ids(asNusrat, '')).toEqual([early, other]);
      expect(await ids(asTanvir, '')).toEqual([late]);
    });

    it("asking for someone else's gives nothing", async () => {
      expect(await ids(asAyesha, `patient=${rahim}`)).toEqual([]);
      expect(await ids(asAyesha, `_id=${early}`)).toEqual([]);
      expect(await ids(asTanvir, `practitioner=${nusrat}`)).toEqual([]);
    });

    it('filters by patient, practitioner, date and status', async () => {
      expect(await ids(asAdmin, `patient=Patient/${rahim}`)).toEqual([
        early,
        late,
      ]);
      expect(await ids(asRahim, `practitioner=${tanvir}`)).toEqual([late]);
      expect(await ids(asRahim, 'date=2035-03-05')).toEqual([early, late]);
      expect(await ids(asRahim, 'date=ge2035-03-06')).toEqual([]);
      expect(await ids(asRahim, 'status=cancelled')).toEqual([]);
    });

    it('pages with a next link', async () => {
      const res = await asRahim.get('/fhir/Appointment?_count=1').expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.link[1]).toEqual({
        relation: 'next',
        url: 'http://localhost:3001/fhir/Appointment?_count=1&_offset=1',
      });
    });

    it('400 for a bad value', async () => {
      await asRahim.get('/fhir/Appointment?status=arrived').expect(400);
      await asRahim.get('/fhir/Appointment?patient=xyz').expect(400);
    });
  });

  describe('PUT /fhir/Appointment/:id', () => {
    const put = (api: Api, id: string, body: object) =>
      api
        .put(`/fhir/Appointment/${id}`)
        .set('Content-Type', 'application/fhir+json')
        .send(JSON.stringify(body));

    /** Rahim books Nusrat; returns the resource as he reads it. */
    async function mine() {
      const res = await book(asRahim, appointment(rahim, nusrat)).expect(201);
      return res.body as { id: string; status: string };
    }

    it('a patient cancels: version 2, and the time is free again', async () => {
      const read = await mine();
      const res = await put(asRahim, read.id, {
        ...read,
        status: 'cancelled',
      })
        .expect(200)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body).toMatchObject({
        status: 'cancelled',
        meta: { versionId: '2' },
      });
      await booked(asAyesha, appointment(ayesha, nusrat));
    });

    it('403 for another change, 404 for someone else, 400 for a wrong id', async () => {
      const read = await mine();
      const cancel = { ...read, status: 'cancelled' };

      await put(asRahim, read.id, {
        ...cancel,
        start: '2035-03-05T05:00:00Z',
        end: '2035-03-05T05:20:00Z',
      }).expect(403);
      await put(asAyesha, read.id, cancel).expect(404);
      await put(asTanvir, read.id, cancel).expect(404);
      await put(asRahim, read.id, { ...cancel, id: UNKNOWN_ID }).expect(400);
    });

    it('400 once it has started, though the doctor may still record it', async () => {
      const read = await mine();
      // POST refuses past times, so move the row in the database.
      await prisma.appointment.update({
        where: { id: read.id },
        data: {
          start: new Date('2020-01-01T04:00:00Z'),
          end: new Date('2020-01-01T04:20:00Z'),
        },
      });

      await put(asRahim, read.id, { ...read, status: 'cancelled' }).expect(400);
      await put(asNusrat, read.id, { ...read, status: 'noshow' }).expect(200);
    });
  });

  it('reminders: 24 hours and 1 hour before, not when cancelled', async () => {
    // A day no other test uses, so only this appointment is due.
    const start = '2036-05-06T04:00:00.000Z';
    const { body } = await book(asAdmin, {
      ...appointment(rahim, nusrat),
      start,
      end: '2036-05-06T04:20:00Z',
    }).expect(201);
    const id = body.id as string;
    const reminders = app.get(AppointmentRemindersService);
    const queue = app.get<Queue>(getQueueToken(REMINDERS_QUEUE));

    /** Takes the job out of Redis: no worker runs in tests. */
    const takeJob = async (dueAt: string) => {
      const jobId = `appointment-${id}-${Date.parse(dueAt)}`;
      const data = (await queue.getJob(jobId))?.data as unknown;
      await queue.remove(jobId);
      const job = {
        kind: 'appointment' as const,
        appointmentId: id,
        start,
        dueAt,
      };
      expect(data).toEqual(job);
      return job;
    };

    const dayBefore = new Date('2036-05-05T04:02:00Z');
    expect(await reminders.queueDue(dayBefore)).toBe(1);
    const first = await takeJob('2036-05-05T04:00:00.000Z');
    expect(await reminders.send(first, dayBefore)).toBe(true);
    expect(await reminders.send(first, dayBefore)).toBe(false);
    expect(await reminders.queueDue(dayBefore)).toBe(0);

    const hourBefore = new Date('2036-05-06T03:02:00Z');
    expect(await reminders.queueDue(hourBefore)).toBe(1);
    const second = await takeJob('2036-05-06T03:00:00.000Z');
    // Cancelled while the job was waiting in the queue.
    await asAdmin
      .put(`/fhir/Appointment/${id}`)
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify({ ...body, status: 'cancelled' }))
      .expect(200);
    expect(await reminders.send(second, hourBefore)).toBe(false);
  });

  describe('GET /api/practitioners/:id/slots', () => {
    const slots = (id: string, date = '2035-03-05') =>
      `/api/practitioners/${id}/slots?date=${date}`;

    it('a booked slot disappears for everyone; a free one can be booked', async () => {
      await booked(asRahim, appointment(rahim, nusrat));

      const res = await asAyesha
        .get(slots(nusrat))
        .expect(200)
        .expect('Content-Type', /^application\/json/);
      expect(res.body).toMatchObject({
        date: '2035-03-05',
        timeZone: 'Asia/Dhaka',
      });
      expect(res.body.slots).toHaveLength(23);
      expect(res.body.slots[0]).toEqual({
        start: '2035-03-05T03:00:00.000Z',
        end: '2035-03-05T03:20:00.000Z',
      });
      const starts = (res.body.slots as { start: string }[]).map(
        (slot) => slot.start,
      );
      expect(starts).not.toContain('2035-03-05T04:00:00.000Z');

      // Use the first free slot exactly as the API returned it.
      await booked(asAyesha, {
        ...appointment(ayesha, nusrat),
        ...res.body.slots[0],
      });
    });

    it('400 bad date or id, 401 no token, 404 unknown doctor', async () => {
      const bad = await asRahim.get(slots(nusrat, '2035-02-30')).expect(400);
      expect(bad.body.message).toEqual([
        'date: must be a real date as YYYY-MM-DD',
      ]);
      await asRahim.get(`/api/practitioners/${nusrat}/slots`).expect(400);
      await asRahim.get(slots('xyz')).expect(400);
      await asRahim.get(slots(UNKNOWN_ID)).expect(404);
      await request(app.getHttpServer()).get(slots(nusrat)).expect(401);
    });
  });
});
