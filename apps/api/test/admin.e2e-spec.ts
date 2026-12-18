import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const URL = '/api/admin/practitioners';
const EMAIL = 'e2e-doctor@example.test';
const FAMILY = 'E2eadmin';

const newDoctor = {
  email: EMAIL,
  password: 'a long first passphrase',
  given: 'Nusrat',
  family: FAMILY,
  prefix: 'Dr.',
  qualification: 'MBBS',
};

// Needs Postgres running. Uses the real database; cleans up after each test.
describe('/api/admin/practitioners (e2e)', () => {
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

  afterEach(async () => {
    // User first: the foreign key (onDelete: Restrict) protects the doctor.
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await prisma.practitioner.deleteMany({ where: { family: FAMILY } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('201: the new doctor can log in and edit their own profile', async () => {
    const admin = await loginAs(app, 'admin');
    const created = await admin.post(URL).send(newDoctor).expect(201);

    expect(created.body).toEqual({
      id: expect.any(String),
      email: EMAIL,
      role: 'practitioner',
      practitionerId: expect.any(String),
    }); // so: no token, no password, no hash

    // A REAL login, not the test helper: the whole chain has to work.
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: EMAIL, password: newDoctor.password })
      .expect(200);
    const doctor = request
      .agent(app.getHttpServer())
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    const path = `/fhir/Practitioner/${created.body.practitionerId}`;
    const profile = await doctor.get(path).expect(200);
    expect(profile.body).toMatchObject({
      active: true,
      name: [{ family: FAMILY, given: ['Nusrat'], prefix: ['Dr.'] }],
      qualification: [{ code: { text: 'MBBS' } }],
    });
    await doctor.put(path).send(profile.body).expect(200);
  });

  it('409 for a taken email, with no half-created doctor', async () => {
    const admin = await loginAs(app, 'admin');
    await admin.post(URL).send(newDoctor).expect(201);

    await admin
      .post(URL)
      .send({ ...newDoctor, email: EMAIL.toUpperCase() })
      .expect(409);

    expect(await prisma.practitioner.count({ where: { family: FAMILY } })).toBe(
      1,
    );
  });

  it.each(['patient', 'practitioner'] as const)(
    '403 for a %s, and nothing is created',
    async (role) => {
      const api = await loginAs(app, role);
      await api.post(URL).send(newDoctor).expect(403);

      expect(await prisma.user.count({ where: { email: EMAIL } })).toBe(0);
    },
  );

  it('401 without a token', async () => {
    await request(app.getHttpServer()).post(URL).send(newDoctor).expect(401);
  });

  it('400 lists every problem', async () => {
    const admin = await loginAs(app, 'admin');
    const res = await admin
      .post(URL)
      .send({ email: 'nope', password: 'short', given: ' ' })
      .expect(400);

    expect((res.body.message as string[]).map((m) => m.split(':')[0])).toEqual([
      'email',
      'password',
      'given',
      'family',
    ]);
  });
});
