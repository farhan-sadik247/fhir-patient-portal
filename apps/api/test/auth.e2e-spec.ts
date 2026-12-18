import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { JwtPayload } from './../src/auth/auth.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const EMAIL = 'e2e-auth@example.test';
const PASSWORD = 'a long e2e passphrase';

const registerBody = {
  email: ' E2E-Auth@Example.test ',
  password: PASSWORD,
  given: 'Rahima',
  family: 'E2eauth',
  gender: 'female',
  birthDate: '1995-07-01',
};

// Needs Postgres running. Uses the real database; cleans up in afterAll.
describe('/api/auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // User first: the foreign key (onDelete: Restrict) blocks deleting a
    // Patient that still has an account.
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await prisma.patient.deleteMany({ where: { family: 'E2eauth' } });
    await app.close();
  });

  describe('POST /api/auth/register', () => {
    it('201: creates Patient + User, returns a valid token', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(registerBody)
        .expect(201)
        .expect('Content-Type', /application\/json/);

      const { accessToken, user } = res.body as {
        accessToken: string;
        user: { id: string; role: string; patientId: string };
      };
      expect(user.role).toBe('patient');

      // The token was signed with JWT_SECRET from .env, and carries our claims.
      const payload = await app
        .get(JwtService)
        .verifyAsync<JwtPayload>(accessToken);
      expect(payload).toMatchObject({
        sub: user.id,
        role: 'patient',
        patientId: user.patientId,
      });

      // The FHIR Patient exists and is readable through the FHIR API.
      const patient = await request(app.getHttpServer())
        .get(`/fhir/Patient/${user.patientId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(patient.body.name).toEqual([
        { use: 'official', family: 'E2eauth', given: ['Rahima'] },
      ]);

      // Email stored normalised; the password never appears in the response.
      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row?.email).toBe(EMAIL);
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
      expect(res.body.user).not.toHaveProperty('passwordHash');
    });

    it('409 for a taken email, and rolls back the Patient (no orphan)', async () => {
      const patientsBefore = await prisma.patient.count({
        where: { family: 'E2eauth' },
      });

      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ ...registerBody, email: 'E2E-AUTH@example.test' })
        .expect(409);

      expect(res.body.message).toBe(
        'An account with this email already exists',
      );
      // The Patient insert ran first, inside the transaction, and was undone.
      expect(await prisma.patient.count({ where: { family: 'E2eauth' } })).toBe(
        patientsBefore,
      );
    });

    it('400 with every problem listed (Nest JSON, not OperationOutcome)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          email: 'not-an-email',
          password: 'short',
          given: 'X',
          gender: 'banana',
          birthDate: '1995',
        })
        .expect(400);

      expect(res.body.resourceType).toBeUndefined();
      const fields = (res.body.message as string[]).map((m) => m.split(':')[0]);
      expect(fields).toEqual([
        'email',
        'password',
        'family',
        'gender',
        'birthDate',
      ]);
    });
  });

  describe('POST /api/auth/login', () => {
    it('200 with a token for the right password (email in any case)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'E2E-auth@EXAMPLE.test', password: PASSWORD })
        .expect(200);

      expect(res.body.user.role).toBe('patient');
      expect((res.body.accessToken as string).split('.')).toHaveLength(3);
    });

    it('the login token works on GET /api/auth/me', async () => {
      const login = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: EMAIL, password: PASSWORD })
        .expect(200);

      const me = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);

      expect(me.body).toEqual({ ...login.body.user, email: EMAIL });
    });

    it('same 401 for a wrong password and an unknown email', async () => {
      const wrongPassword = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: EMAIL, password: 'not the password' })
        .expect(401);
      const unknownEmail = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'nobody-e2e@example.test', password: PASSWORD })
        .expect(401);

      expect(unknownEmail.body).toEqual(wrongPassword.body);
      expect(wrongPassword.body.message).toBe('Invalid email or password');
    });

    it('400 when a field is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: EMAIL })
        .expect(400);
    });
  });
});
