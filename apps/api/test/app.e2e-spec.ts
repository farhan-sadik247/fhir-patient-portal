import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  // Needs Postgres running (docker compose up -d), like the whole e2e suite.
  it('/api/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });

  // FhirExceptionFilter: unknown FHIR routes answer with an OperationOutcome.
  it('/fhir/Nope (GET) → 404 OperationOutcome', () => {
    return request(app.getHttpServer())
      .get('/fhir/Nope')
      .expect(404)
      .expect('Content-Type', /application\/fhir\+json/)
      .expect({
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'error',
            code: 'not-found',
            diagnostics: 'Cannot GET /fhir/Nope',
          },
        ],
      });
  });

  // ...but non-FHIR routes keep Nest's default error JSON.
  it('/api/nope (GET) → Nest default 404', () => {
    return request(app.getHttpServer())
      .get('/api/nope')
      .expect(404)
      .expect('Content-Type', /application\/json/)
      .expect({
        message: 'Cannot GET /api/nope',
        error: 'Not Found',
        statusCode: 404,
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
