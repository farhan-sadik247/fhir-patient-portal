import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { setupSwagger } from './../src/swagger.js';

// Needs Postgres running (AppModule connects on startup), like the whole e2e suite.
describe('Swagger /docs (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupSwagger(app); // same function main.ts calls
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /docs serves the Swagger UI as HTML (not FHIR JSON)', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
  });

  it('GET /docs-json lists the FHIR and Health endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);

    const paths = Object.keys(res.body.paths as object);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/fhir/Patient',
        '/fhir/Patient/{id}',
        '/fhir/Practitioner',
        '/fhir/Practitioner/{id}',
        '/fhir/Appointment',
        '/fhir/Appointment/{id}',
        '/fhir/Encounter',
        '/fhir/Encounter/{id}',
        '/api/practitioners/{id}/slots',
        '/api/uploads',
        '/api/uploads/lab-report',
        '/api/uploads/{id}',
        '/api/uploads/{id}/confirm',
        '/api/insights/trends',
        '/api/health',
        '/api/admin/practitioners',
      ]),
    );
  });

  it('documents the search parameters and FHIR JSON examples', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json');
    const search = res.body.paths['/fhir/Patient'].get;

    const names = (search.parameters as { name: string }[]).map((p) => p.name);
    expect(names).toEqual(
      expect.arrayContaining([
        '_id',
        'name',
        'family',
        'given',
        'birthdate',
        'gender',
        '_count',
        '_offset',
      ]),
    );
    expect(
      search.responses['200'].content['application/fhir+json'].example
        .resourceType,
    ).toBe('Bundle');
  });
});
