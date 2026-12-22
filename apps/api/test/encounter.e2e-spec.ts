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

  it("403 for a patient, and for another doctor's visit", async () => {
    await record(asRahim, visit(rahim, nusrat)).expect(403);
    await record(asTanvir, visit(rahim, nusrat)).expect(403);
  });
});
