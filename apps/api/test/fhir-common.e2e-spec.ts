import {
  Controller,
  Get,
  INestApplication,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { Public } from './../src/auth/public.decorator.js';

// There is no real FHIR controller yet (Patient comes later in Phase 1), so
// this test-only controller gives the global FHIR filter and interceptor a
// /fhir route to work on. It exists only inside this test file.
@Public() // this file tests the filter and interceptor, not the guards
@Controller('fhir/Test')
class TestFhirController {
  @Get()
  ok() {
    return { resourceType: 'Patient', id: 'test' };
  }

  @Get('missing')
  missing() {
    throw new NotFoundException('Patient/missing not found');
  }
}

// Needs Postgres running (docker compose up -d), like the whole e2e suite.
describe('FHIR common: content type and errors (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestFhirController],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('a successful /fhir response is application/fhir+json', () => {
    return request(app.getHttpServer())
      .get('/fhir/Test')
      .expect(200)
      .expect('Content-Type', 'application/fhir+json; charset=utf-8')
      .expect({ resourceType: 'Patient', id: 'test' });
  });

  it('an error thrown in a /fhir handler is an OperationOutcome', () => {
    return request(app.getHttpServer())
      .get('/fhir/Test/missing')
      .expect(404)
      .expect('Content-Type', 'application/fhir+json; charset=utf-8')
      .expect({
        resourceType: 'OperationOutcome',
        issue: [
          {
            severity: 'error',
            code: 'not-found',
            diagnostics: 'Patient/missing not found',
          },
        ],
      });
  });

  it('a non-FHIR route keeps application/json', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect('Content-Type', 'application/json; charset=utf-8');
  });
});
