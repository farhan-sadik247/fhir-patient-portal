import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toEncounterData } from './../src/fhir/encounter/encounter.mapper.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres running. Rahim visited Nusrat and Tanvir, Ayesha only
// Tanvir. Observations are deleted after every test, the rest at the end.
describe('Observations (e2e)', () => {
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

    rahim = await patient('E2eobsrahim');
    ayesha = await patient('E2eobsayesha');
    nusrat = await doctor('E2eobsnusrat');
    tanvir = await doctor('E2eobstanvir');
    farzana = await doctor('E2eobsfarzana');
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
    await prisma.observation.deleteMany({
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

  const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';
  const loinc = (code: string) => ({
    coding: [{ system: 'http://loinc.org', code }],
  });
  /** A fasting blood sugar, measured on 5 March 2025. */
  const sugar = (patient: string, doctor: string, change = {}) => ({
    resourceType: 'Observation',
    status: 'final',
    category: [{ coding: [{ system: CATEGORY, code: 'laboratory' }] }],
    code: loinc('1558-6'),
    subject: { reference: `Patient/${patient}` },
    performer: [{ reference: `Practitioner/${doctor}` }],
    effectiveDateTime: '2025-03-05T03:00:00Z',
    valueQuantity: { value: 108, unit: 'mg/dL' },
    ...change,
  });
  const part = (code: string, value: number) => ({
    code: loinc(code),
    valueQuantity: { value, unit: 'mmHg' },
  });
  const pressure = {
    category: [{ coding: [{ system: CATEGORY, code: 'vital-signs' }] }],
    code: loinc('85354-9'),
    valueQuantity: undefined,
    component: [part('8480-6', 132), part('8462-4', 86)],
  };

  const record = (api: Api, body: object) =>
    api
      .post('/fhir/Observation')
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));
  const put = (api: Api, id: string, body: object) =>
    api
      .put(`/fhir/Observation/${id}`)
      .set('Content-Type', 'application/fhir+json')
      .send(JSON.stringify(body));

  it('a doctor records a result: 201, Location, readable by the right people', async () => {
    const body = sugar(rahim, nusrat, {
      encounter: { reference: `Encounter/${rahimVisit}` },
    });
    const res = await record(asNusrat, body)
      .expect(201)
      .expect('Content-Type', FHIR_JSON);

    expect(res.body).toMatchObject({ ...body, meta: { versionId: '1' } });
    expect(res.headers.location).toBe(
      `http://localhost:3001/fhir/Observation/${res.body.id}/_history/1`,
    );
    const path = `/fhir/Observation/${res.body.id}`;
    // Tanvir didn't record it, but Rahim is their patient too.
    for (const api of [asNusrat, asTanvir, asRahim, asAdmin]) {
      expect((await api.get(path).expect(200)).body).toEqual(res.body);
    }
    await asAyesha.get(path).expect(404);
    await asFarzana.get(path).expect(404);
  });

  it('blood pressure: both numbers in one result, or a 400', async () => {
    const res = await record(asNusrat, sugar(rahim, nusrat, pressure));
    expect(res.status).toBe(201);
    expect(res.body.component).toHaveLength(2);

    const half = { ...pressure, component: [part('8480-6', 132)] };
    await record(asNusrat, sugar(rahim, nusrat, half)).expect(400);
  });

  it("403 for someone else's or an unknown patient, or another name", async () => {
    await record(asNusrat, sugar(ayesha, nusrat)).expect(403);
    await record(asNusrat, sugar(UNKNOWN_ID, nusrat)).expect(403);
    await record(asNusrat, sugar(rahim, tanvir)).expect(403);
    await record(asRahim, sugar(rahim, nusrat)).expect(403);
  });

  it("400 for another patient's visit or an unknown person", async () => {
    const wrongVisit = { encounter: { reference: `Encounter/${ayeshaVisit}` } };
    await record(asNusrat, sugar(rahim, nusrat, wrongVisit)).expect(400);
    await record(asAdmin, sugar(rahim, UNKNOWN_ID)).expect(400);
    const res = await record(asAdmin, sugar(UNKNOWN_ID, nusrat)).expect(400);
    expect(res.body.issue[0].diagnostics).toBe(
      `subject: Patient/${UNKNOWN_ID} does not exist`,
    );
  });

  it('PUT: correct it, cancel it, and then it stays cancelled', async () => {
    const { body } = await record(asNusrat, sugar(rahim, nusrat));
    const id = body.id as string;

    const fixed = { ...body, valueQuantity: { value: 180, unit: 'mg/dL' } };
    const res = await put(asNusrat, id, fixed).expect(200);
    expect(res.body).toMatchObject({
      valueQuantity: { value: 180 },
      meta: { versionId: '2' },
    });
    await put(asNusrat, id, { ...fixed, status: 'cancelled' }).expect(200);
    await put(asNusrat, id, fixed).expect(400);
  });

  it('PUT: 403 for a doctor who can only read it, 404 for one who cannot', async () => {
    const { body } = await record(asNusrat, sugar(rahim, nusrat));
    const id = body.id as string;
    const cancel = { ...body, status: 'cancelled' };

    await put(asTanvir, id, cancel).expect(403);
    await put(asFarzana, id, cancel).expect(404);
    await put(asRahim, id, cancel).expect(403);
    await put(asNusrat, id, { ...cancel, id: UNKNOWN_ID }).expect(400);
    await put(asAdmin, id, cancel).expect(200);
  });

  describe('GET /fhir/Observation?search', () => {
    let march: string; // Rahim, sugar, 5 March, by Nusrat
    let april: string; // Rahim, sugar, 5 April, by Tanvir, preliminary
    let bp: string; //    Rahim, blood pressure, 6 March, by Nusrat
    let other: string; // Ayesha, sugar, 5 March, by Tanvir

    beforeEach(async () => {
      const add = async (api: Api, body: object) =>
        (await record(api, body).expect(201)).body.id as string;
      march = await add(asNusrat, sugar(rahim, nusrat));
      april = await add(
        asTanvir,
        sugar(rahim, tanvir, {
          status: 'preliminary',
          effectiveDateTime: '2025-04-05T03:00:00Z',
        }),
      );
      bp = await add(
        asNusrat,
        sugar(rahim, nusrat, {
          ...pressure,
          effectiveDateTime: '2025-03-06T04:00:00Z',
        }),
      );
      other = await add(asTanvir, sugar(ayesha, tanvir));
    });

    async function ids(api: Api, query: string): Promise<string[]> {
      const res = await api.get(`/fhir/Observation?${query}`).expect(200);
      const entries = res.body.entry as { resource: { id: string } }[];
      expect(res.body.total).toBe(entries.length);
      return entries.map((entry) => entry.resource.id);
    }

    it('newest first; doctors see all of their own patients', async () => {
      expect(await ids(asRahim, '')).toEqual([april, bp, march]);
      expect(await ids(asAyesha, '')).toEqual([other]);
      expect(await ids(asNusrat, '')).toEqual([april, bp, march]);
      expect((await ids(asTanvir, '')).sort()).toEqual(
        [march, april, bp, other].sort(),
      );
      expect(await ids(asFarzana, '')).toEqual([]);
    });

    it('filters by code, category, date and status', async () => {
      const system = encodeURIComponent('http://loinc.org|1558-6');
      expect(await ids(asRahim, 'code=1558-6')).toEqual([april, march]);
      expect(await ids(asRahim, `code=${system}`)).toEqual([april, march]);
      expect(await ids(asRahim, 'category=vital-signs')).toEqual([bp]);
      expect(await ids(asRahim, 'date=2025-03')).toEqual([bp, march]);
      expect(await ids(asRahim, 'status=preliminary')).toEqual([april]);
      expect(await ids(asRahim, 'code=1558-6&date=lt2025-04')).toEqual([march]);
    });

    it('never shows more than you may see', async () => {
      expect(await ids(asNusrat, `patient=${ayesha}`)).toEqual([]);
      expect(await ids(asAyesha, `_id=${march}`)).toEqual([]);
    });

    it('pages with a next link; 400 for a bad value', async () => {
      const res = await asRahim.get('/fhir/Observation?_count=2').expect(200);
      expect(res.body.total).toBe(3);
      expect(res.body.link[1]).toEqual({
        relation: 'next',
        url: 'http://localhost:3001/fhir/Observation?_count=2&_offset=2',
      });
      await asRahim.get('/fhir/Observation?code=sugar').expect(400);
    });
  });
});
