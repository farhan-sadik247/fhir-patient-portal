import { INestApplication } from '@nestjs/common';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const FHIR_JSON = 'application/fhir+json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

const nusrat: FhirPractitioner = {
  resourceType: 'Practitioner',
  name: [{ family: 'E2ekarim', given: ['Nusrat'], prefix: ['Dr.'] }],
  qualification: [{ code: { text: 'MBBS' } }],
};
const tanvir: FhirPractitioner = {
  resourceType: 'Practitioner',
  active: false,
  name: [{ family: 'E2ealam', given: ['Tanvir'] }],
};

// Needs Postgres running. There is no POST route yet, so the rows are
// inserted with Prisma; they are deleted in afterAll.
describe('/fhir/Practitioner (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let nusratId: string;
  let tanvirId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  // Fresh rows for every test, so no test depends on another one's update.
  beforeEach(async () => {
    const insert = async (doctor: FhirPractitioner) =>
      (await prisma.practitioner.create({ data: toPractitionerData(doctor) }))
        .id;
    nusratId = await insert(nusrat);
    tanvirId = await insert(tanvir);
  });

  afterEach(async () => {
    await prisma.practitioner.deleteMany({
      where: { id: { in: [nusratId, tanvirId] } },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /:id', () => {
    it('a patient can read a doctor', async () => {
      const api = await loginAs(app, 'patient');
      const res = await api
        .get(`/fhir/Practitioner/${nusratId}`)
        .expect(200)
        .expect('Content-Type', FHIR_JSON);

      expect(res.body).toMatchObject({
        ...nusrat,
        id: nusratId,
        meta: { versionId: '1' },
      });
    });

    it('401 without a token, 404 for an unknown id, 400 for a bad id', async () => {
      const api = await loginAs(app, 'patient');
      await request(app.getHttpServer())
        .get(`/fhir/Practitioner/${nusratId}`)
        .expect(401);
      await api.get(`/fhir/Practitioner/${UNKNOWN_ID}`).expect(404);
      await api.get('/fhir/Practitioner/xyz').expect(400);
    });
  });

  describe('GET ?search', () => {
    /** Family names found, limited to this file's two rows. */
    async function families(query: string): Promise<string[]> {
      const api = await loginAs(app, 'patient');
      const res = await api
        .get(`/fhir/Practitioner?${query}&_id=${nusratId},${tanvirId}`)
        .expect(200)
        .expect('Content-Type', FHIR_JSON);
      expect(res.body.type).toBe('searchset');
      return (
        res.body.entry as { resource: { name: { family: string }[] } }[]
      ).map((entry) => entry.resource.name[0].family);
    }

    it.each([
      ['', ['E2ealam', 'E2ekarim']], //           ordered by family
      ['name=e2ekar', ['E2ekarim']], //           family
      ['name=tan', ['E2ealam']], //               given
      ['name:exact=Nusrat', ['E2ekarim']],
      ['active=true', ['E2ekarim']], //           not sent → true
      ['active=false', ['E2ealam']],
      ['active=true,false', ['E2ealam', 'E2ekarim']],
      ['active=false&name=nusrat', []], //        AND
    ])('"%s" → %j', async (query, expected) => {
      expect(await families(query)).toEqual(expected);
    });

    it('400 for active=yes', async () => {
      const api = await loginAs(app, 'patient');
      await api.get('/fhir/Practitioner?active=yes').expect(400);
    });
  });

  describe('PUT /:id', () => {
    const changed = (id: string) => ({
      ...nusrat,
      id,
      qualification: [{ code: { text: 'MBBS, FCPS' } }],
    });

    it('a doctor updates their own profile: version 2', async () => {
      const api = await loginAs(app, 'practitioner', {
        practitionerId: nusratId,
      });
      const res = await api
        .put(`/fhir/Practitioner/${nusratId}`)
        .set('Content-Type', 'application/fhir+json')
        .send(JSON.stringify(changed(nusratId)))
        .expect(200);

      expect(res.body.meta.versionId).toBe('2');
      expect(res.body.qualification[0].code.text).toBe('MBBS, FCPS');
    });

    it('an admin updates any profile', async () => {
      const api = await loginAs(app, 'admin');
      await api
        .put(`/fhir/Practitioner/${nusratId}`)
        .send(changed(nusratId))
        .expect(200);
      await api
        .put(`/fhir/Practitioner/${UNKNOWN_ID}`)
        .send(changed(UNKNOWN_ID))
        .expect(404);
    });

    it.each(['practitioner', 'patient'] as const)(
      '403 for another %s, and nothing changes',
      async (role) => {
        // The other doctor, or a patient whose patientId is this very id.
        const api = await loginAs(
          app,
          role,
          role === 'practitioner'
            ? { practitionerId: tanvirId }
            : { patientId: nusratId },
        );
        const res = await api
          .put(`/fhir/Practitioner/${nusratId}`)
          .send(changed(nusratId))
          .expect(403);

        expect(res.body.issue[0].code).toBe('forbidden');
        const row = await prisma.practitioner.findUnique({
          where: { id: nusratId },
        });
        expect(row?.versionId).toBe(1);
      },
    );

    it('400 for an invalid body or an id that does not match', async () => {
      const api = await loginAs(app, 'admin');
      const invalid = await api
        .put(`/fhir/Practitioner/${nusratId}`)
        .send({ resourceType: 'Practitioner', id: nusratId, name: [] })
        .expect(400);
      expect(invalid.body.issue[0].diagnostics).toMatch(/^name: /);

      await api
        .put(`/fhir/Practitioner/${nusratId}`)
        .send(changed(tanvirId))
        .expect(400);
    });
  });
});
