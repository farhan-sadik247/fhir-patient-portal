import { ConflictException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { verifyPassword } from './../src/users/password.js';
import { UsersModule } from './../src/users/users.module.js';
import { UsersService } from './../src/users/users.service.js';

// No HTTP routes yet (register/login come next): this checks UsersService
// against the real database, especially the unique indexes and the shape of
// Prisma's P2002 error, which a fake can't prove.
// UsersModule isn't imported by AppModule yet, so the test imports it.
describe('UsersService against PostgreSQL (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let users: UsersService;
  const email = 'e2e-users@example.test';

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule, UsersModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    users = moduleRef.get(UsersService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await moduleRef.close(); // runs onModuleDestroy: closes the DB pool
  });

  it('creates a user, hashes the password, never returns the hash', async () => {
    const created = await users.create({
      email: 'E2E-Users@Example.test',
      password: 'correct horse battery staple',
      role: 'patient',
    });

    expect(created.email).toBe(email);
    expect(created.role).toBe('patient');
    expect(created).not.toHaveProperty('passwordHash');
    expect(await users.findById(created.id)).not.toHaveProperty('passwordHash');

    const row = await users.findByEmailForLogin(email);
    expect(row?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(
      await verifyPassword(row!.passwordHash, 'correct horse battery staple'),
    ).toBe(true);
  });

  it('409 for the same email in another case', async () => {
    await expect(
      users.create({
        email: ' e2e-USERS@example.TEST',
        password: 'x',
        role: 'admin',
      }),
    ).rejects.toThrow(
      new ConflictException('An account with this email already exists'),
    );
  });

  it('the database rejects an unknown role (Postgres enum)', async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO "User" (id, email, "passwordHash", role, "updatedAt")
        VALUES (gen_random_uuid(), 'e2e-bad-role@example.test', 'x', 'doctor', now())`,
    ).rejects.toThrow();
  });
});
