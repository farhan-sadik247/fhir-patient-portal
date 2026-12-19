import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

const newPatient = {
  resourceType: 'Patient',
  id: 'client-chose-this', // must be ignored on create
  name: [{ use: 'official', family: 'E2etest', given: ['Rahim'] }],
  gender: 'male',
  birthDate: '1990-05-20',
};

/** Sends a body the way a FHIR client does: application/fhir+json. */
function fhirBody(body: unknown): string {
  return JSON.stringify(body);
}

// Needs Postgres running (docker compose up -d), like the whole e2e suite.
// Uses the real database; every row created here is deleted in afterAll.
describe('/fhir/Patient (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  // Sends every request as an admin, who may do everything. Who may do what
  // is tested in access.e2e-spec.ts.
  let api: Awaited<ReturnType<typeof loginAs>>;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    api = await loginAs(app, 'admin');
  });

  afterAll(async () => {
    await prisma.patient.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
  });

  /** POST a patient and remember its id for cleanup. */
  async function createPatient() {
    const res = await api
      .post('/fhir/Patient')
      .set('Content-Type', 'application/fhir+json')
      .send(fhirBody(newPatient))
      .expect(201);
    createdIds.push(res.body.id as string);
    return res;
  }

  describe('POST', () => {
    it('creates the patient: 201, server id, version 1, Location header', async () => {
      const res = await createPatient();

      expect(res.headers['content-type']).toBe(FHIR_JSON);
      expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.id).not.toBe('client-chose-this');
      expect(res.body).toMatchObject({
        resourceType: 'Patient',
        meta: { versionId: '1' },
        name: newPatient.name,
        birthDate: '1990-05-20',
      });
      expect(res.headers.location).toBe(
        `http://localhost:3001/fhir/Patient/${res.body.id}/_history/1`,
      );
    });

    it('also accepts plain application/json', async () => {
      const res = await api
        .post('/fhir/Patient')
        .send(newPatient) // supertest sets application/json
        .expect(201);
      createdIds.push(res.body.id as string);
    });

    it('rejects a body that is not a Patient: 400 OperationOutcome', async () => {
      const res = await api
        .post('/fhir/Patient')
        .set('Content-Type', 'application/fhir+json')
        .send(fhirBody({ ...newPatient, resourceType: 'Observation' }))
        .expect(400);

      expect(res.body.resourceType).toBe('OperationOutcome');
      expect(res.body.issue[0].diagnostics).toMatch(/^resourceType: /);
    });

    it('lists every validation problem as its own issue, and saves nothing', async () => {
      const res = await api
        .post('/fhir/Patient')
        .set('Content-Type', 'application/fhir+json')
        .send(
          fhirBody({
            resourceType: 'Patient',
            name: [{ use: 'official' }],
            gender: 'banana',
            birthDate: '1990-02-30',
          }),
        )
        .expect(400)
        .expect('Content-Type', FHIR_JSON);

      const issues = res.body.issue as { code: string; diagnostics: string }[];
      expect(issues.map((i) => i.code)).toEqual([
        'invalid',
        'invalid',
        'invalid',
      ]);
      // "path: message", path joined with dots by the pipe.
      expect(issues.map((i) => i.diagnostics.split(':')[0])).toEqual([
        'name.0',
        'gender',
        'birthDate',
      ]);
      // Look for this patient only: other e2e files add patients in parallel,
      // so the total number of rows can change during this test.
      expect(await prisma.patient.count({ where: { gender: 'banana' } })).toBe(
        0,
      );
    });

    it('keeps FHIR fields the schema does not check', async () => {
      const address = [{ city: 'Dhaka', country: 'BD' }];
      const res = await api
        .post('/fhir/Patient')
        .set('Content-Type', 'application/fhir+json')
        .send(fhirBody({ ...newPatient, address }))
        .expect(201);
      createdIds.push(res.body.id as string);

      expect(res.body.address).toEqual(address);
    });
  });

  describe('GET /:id', () => {
    it('reads back what was created', async () => {
      const created = await createPatient();

      const res = await api
        .get(`/fhir/Patient/${created.body.id}`)
        .expect(200)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body).toEqual(created.body);
    });

    it('404 OperationOutcome for an unknown id', async () => {
      const res = await api
        .get(`/fhir/Patient/${UNKNOWN_ID}`)
        .expect(404)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body.issue[0]).toMatchObject({ code: 'not-found' });
    });

    it('400 OperationOutcome (not 500) for a malformed id', async () => {
      const res = await api
        .get('/fhir/Patient/xyz')
        .expect(400)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body.resourceType).toBe('OperationOutcome');
    });
  });

  describe('PUT /:id', () => {
    it('replaces the patient and bumps the version to 2', async () => {
      const created = await createPatient();
      const id = created.body.id as string;

      const res = await api
        .put(`/fhir/Patient/${id}`)
        .set('Content-Type', 'application/fhir+json')
        .send(
          fhirBody({
            ...newPatient,
            id,
            gender: 'other',
            name: [{ family: 'E2etest' }],
          }),
        )
        .expect(200)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body.meta.versionId).toBe('2');
      expect(res.body.gender).toBe('other');
      // Full replace: the old name (with given "Rahim") is gone, not merged.
      expect(res.body.name).toEqual([{ family: 'E2etest' }]);
    });

    it('400 for an invalid body, before the id check', async () => {
      const created = await createPatient();

      const res = await api
        .put(`/fhir/Patient/${created.body.id}`)
        .set('Content-Type', 'application/fhir+json')
        .send(fhirBody({ resourceType: 'Patient', id: created.body.id }))
        .expect(400);

      expect(res.body.issue).toHaveLength(3); // name, gender, birthDate
    });

    it('400 when the body id does not match the URL', async () => {
      const created = await createPatient();

      const res = await api
        .put(`/fhir/Patient/${created.body.id}`)
        .set('Content-Type', 'application/fhir+json')
        .send(fhirBody({ ...newPatient, id: UNKNOWN_ID }))
        .expect(400);

      expect(res.body.issue[0].diagnostics).toMatch(/must match the URL id/);
    });

    it('404 for an unknown id', async () => {
      await api
        .put(`/fhir/Patient/${UNKNOWN_ID}`)
        .set('Content-Type', 'application/fhir+json')
        .send(fhirBody({ ...newPatient, id: UNKNOWN_ID }))
        .expect(404);
    });
  });

  describe('ownership (patient A and patient B)', () => {
    it('A can read and update A', async () => {
      const a = (await createPatient()).body;
      const asA = await loginAs(app, 'patient', {
        patientId: a.id as string,
      });

      await asA.get(`/fhir/Patient/${a.id}`).expect(200);
      await asA
        .put(`/fhir/Patient/${a.id}`)
        .send({ ...newPatient, id: a.id })
        .expect(200);
    });

    it('A gets 403 on B, and B stays unchanged', async () => {
      const a = (await createPatient()).body;
      const b = (await createPatient()).body;
      const asA = await loginAs(app, 'patient', {
        patientId: a.id as string,
      });

      const read = await asA
        .get(`/fhir/Patient/${b.id}`)
        .expect(403)
        .expect('Content-Type', FHIR_JSON);
      expect(read.body.issue[0].code).toBe('forbidden');
      expect(JSON.stringify(read.body)).not.toContain('E2etest');

      await asA
        .put(`/fhir/Patient/${b.id}`)
        .send({ ...newPatient, id: b.id, gender: 'other' })
        .expect(403);
      const after = await api.get(`/fhir/Patient/${b.id}`).expect(200);
      expect(after.body).toEqual(b);
    });

    it('same 403 for an id that does not exist (no hint)', async () => {
      const a = (await createPatient()).body;
      const asA = await loginAs(app, 'patient', {
        patientId: a.id as string,
      });

      await asA.get(`/fhir/Patient/${UNKNOWN_ID}`).expect(403);
    });
  });

  describe('GET ?search', () => {
    // Four known patients. Your dev database may hold others (from curl), so
    // every search below also sends `_id=<these four>` to stay predictable.
    const seed = {
      hossain: {
        resourceType: 'Patient',
        name: [
          { use: 'official', family: 'Hossain', given: ['Rahim', 'Uddin'] },
          { use: 'maiden', family: 'Khan' },
        ],
        gender: 'male',
        birthDate: '1990-05-20',
      },
      vanDerBerg: {
        resourceType: 'Patient',
        name: [{ family: 'Van Der Berg', given: ['Nusrat'] }],
        gender: 'female',
        birthDate: '1985',
      },
      karim: {
        resourceType: 'Patient',
        name: [{ family: 'Karim', given: ['Rahima'] }],
        gender: 'female',
        birthDate: '2001-01-15',
      },
      wildcard: {
        resourceType: 'Patient',
        name: [{ family: 'Zz%Test' }],
        gender: 'unknown',
        birthDate: '1970-01-01', // outside every birthdate search below
      },
    };
    let ids: string;

    beforeAll(async () => {
      const created: string[] = [];
      for (const patient of Object.values(seed)) {
        const res = await api
          .post('/fhir/Patient')
          .set('Content-Type', 'application/fhir+json')
          .send(fhirBody(patient))
          .expect(201);
        created.push(res.body.id as string);
      }
      createdIds.push(...created);
      ids = created.join(',');
    });

    /** GET /fhir/Patient?<query>&_id=<seed ids>, returns the response. */
    function search(query: string) {
      return api.get(`/fhir/Patient?${query}&_id=${ids}`);
    }

    /** The first family name of each entry, in Bundle order. */
    async function families(query: string): Promise<string[]> {
      const res = await search(query).expect(200);
      return (
        res.body.entry as { resource: { name: { family: string }[] } }[]
      ).map((entry) => entry.resource.name[0].family);
    }

    it('returns a searchset Bundle as application/fhir+json', async () => {
      const res = await search('gender=female')
        .expect(200)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body).toMatchObject({
        resourceType: 'Bundle',
        type: 'searchset',
        total: 2,
      });
      expect(res.body.entry[0].fullUrl).toMatch(
        /^http:\/\/localhost:3001\/fhir\/Patient\/[0-9a-f-]{36}$/,
      );
    });

    it.each([
      // query,                                   expected (ordered by family)
      ['family=kh', ['Hossain']], //               "Khan" is a word start
      ['family=ssa', []], //                       not a word start
      ['family:contains=ssa', ['Hossain']],
      ['family:exact=Khan', ['Hossain']], //       one whole name, from the JSON
      ['family:exact=khan', []], //                exact is case-sensitive
      ['family:exact=Van%20Der%20Berg', ['Van Der Berg']],
      ['name=rah', ['Hossain', 'Karim']], //       given Rahim / Rahima
      ['given:exact=Rahim', ['Hossain']], //       not Rahima
      ['birthdate=1990', ['Hossain']],
      ['birthdate=ge1985&birthdate=lt2000', ['Hossain', 'Van Der Berg']],
      ['birthdate=gt2000', ['Karim']],
      ['gender=male,unknown', ['Hossain', 'Zz%Test']],
      ['family:contains=%25', ['Zz%Test']], //     a literal %, not "anything"
      ['family:contains=_', []], //                a literal _, not "any char"
      ['gender=female&name=rah', ['Karim']], //    AND across params
    ])('%s → %j', async (query, expected) => {
      expect(await families(query)).toEqual(expected);
    });

    it('pages with _count and a next link the client can follow', async () => {
      const first = await search('_count=2').expect(200);
      expect(first.body.total).toBe(4);
      expect(first.body.entry).toHaveLength(2);

      const next = (
        first.body.link as { relation: string; url: string }[]
      ).find((link) => link.relation === 'next');
      expect(next?.url).toContain('_offset=2');

      // Follow it (keep the path and query, drop the host).
      const url = new URL(next!.url);
      const second = await api.get(url.pathname + url.search).expect(200);
      const pages = [...first.body.entry, ...second.body.entry].map(
        (entry: { resource: { name: { family: string }[] } }) =>
          entry.resource.name[0].family,
      );
      expect(pages).toEqual(['Hossain', 'Karim', 'Van Der Berg', 'Zz%Test']);
      expect(
        (second.body.link as { relation: string }[]).map((l) => l.relation),
      ).toEqual(['self']); // last page: no next
    });

    it('_count=0 returns only the total', async () => {
      const res = await search('_count=0').expect(200);

      expect(res.body.total).toBe(4);
      expect(res.body.entry).toEqual([]);
    });

    it('ignores unknown parameters and leaves them out of the self link', async () => {
      const res = await search('foo=bar&gender=female').expect(200);

      expect(res.body.total).toBe(2);
      const self = (res.body.link as { relation: string; url: string }[])[0];
      expect(self.url).toContain('gender=female');
      expect(self.url).not.toContain('foo');
    });

    it.each(['birthdate=banana', 'gender=femal', '_count=-1', '_id=xyz'])(
      '%s → 400 OperationOutcome',
      async (query) => {
        const res = await api
          .get(`/fhir/Patient?${query}`)
          .expect(400)
          .expect('Content-Type', FHIR_JSON);

        expect(res.body.resourceType).toBe('OperationOutcome');
      },
    );
  });
});
