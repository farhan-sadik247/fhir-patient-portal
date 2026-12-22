import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { Role } from './../src/generated/prisma/client.js';
import { loginAs, tokenFor } from './auth-helper.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const PAYLOAD = {
  sub: UNKNOWN_ID,
  role: 'admin',
  patientId: null,
  practitionerId: null,
};

// Needs Postgres running. Writes nothing: every request is refused, is a
// read, or has an invalid body.
describe('Access rules (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('JwtAuthGuard', () => {
    it.each(['/', '/api/health'])('%s is public', async (path) => {
      await request(app.getHttpServer()).get(path).expect(200);
    });

    it('401 without a token: OperationOutcome on /fhir', async () => {
      await request(app.getHttpServer())
        .get('/fhir/Patient')
        .expect(401)
        .expect('Content-Type', /application\/fhir\+json/)
        .expect({
          resourceType: 'OperationOutcome',
          issue: [
            { severity: 'error', code: 'login', diagnostics: 'Unauthorized' },
          ],
        });
    });

    it('401 without a token: Nest JSON on /api', async () => {
      await request(app.getHttpServer())
        .get('/api/auth/me')
        .expect(401)
        .expect({ message: 'Unauthorized', statusCode: 401 });
    });

    /** Every bad token is an ADMIN token, so a 200 would be a real break-in. */
    const badTokens: [string, () => string | Promise<string>][] = [
      ['garbage', () => 'not-a-token'],
      [
        'expired',
        () => app.get(JwtService).signAsync(PAYLOAD, { expiresIn: '-1s' }),
      ],
      [
        'signed with another secret',
        () =>
          app.get(JwtService).signAsync(PAYLOAD, { secret: 'x'.repeat(32) }),
      ],
      [
        'changed after signing',
        async () => {
          const [header, , signature] = (await tokenFor(app, 'patient')).split(
            '.',
          );
          return [header, base64url(PAYLOAD), signature].join('.');
        },
      ],
      [
        'unsigned (alg: none)',
        () =>
          `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(PAYLOAD)}.`,
      ],
    ];

    it.each(badTokens)('401 for a token that is %s', async (_, makeToken) => {
      await request(app.getHttpServer())
        .get('/fhir/Patient')
        .set('Authorization', `Bearer ${await makeToken()}`)
        .expect(401);
    });
  });

  describe('RolesGuard on /fhir/Patient', () => {
    // An allowed role gets PAST the guard, to the 400 (empty body) or 404
    // (unknown id) behind it. A refused role gets 403 for the same request,
    // which also proves that guards run before body validation.
    const rules: [
      method: 'get' | 'post' | 'put',
      path: string,
      expected: Record<Role, number>,
    ][] = [
      [
        'post',
        '/fhir/Patient',
        { patient: 403, practitioner: 403, admin: 400 },
      ],
      [
        'get',
        '/fhir/Patient?_count=0',
        { patient: 403, practitioner: 200, admin: 200 },
      ],
      [
        'get',
        `/fhir/Patient/${UNKNOWN_ID}`,
        { patient: 404, practitioner: 404, admin: 404 },
      ],
      [
        'put',
        `/fhir/Patient/${UNKNOWN_ID}`,
        { patient: 400, practitioner: 403, admin: 400 },
      ],
    ];
    const cases = rules.flatMap(([method, path, expected]) =>
      (Object.keys(expected) as Role[]).map(
        (role) => [method, path, role, expected[role]] as const,
      ),
    );

    it.each(cases)('%s %s as %s → %i', async (method, path, role, status) => {
      // The patient OWNS this id, so only the role decides here. Other
      // people's records: see "ownership" in patient.e2e-spec.ts and
      // patient-access.e2e-spec.ts.
      const links = {
        patient: { patientId: UNKNOWN_ID },
        practitioner: { practitionerId: UNKNOWN_ID },
        admin: {},
      };
      const api = await loginAs(app, role, links[role]);
      const req = api[method](path);
      await (method === 'get' ? req : req.send({})).expect(status);
    });

    it('403 is an OperationOutcome with code "forbidden"', async () => {
      const api = await loginAs(app, 'patient');
      const res = await api.get('/fhir/Patient').expect(403);

      expect(res.body.issue).toEqual([
        {
          severity: 'error',
          code: 'forbidden',
          diagnostics: 'Your role is not allowed to do this',
        },
      ]);
    });
  });
});

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}
