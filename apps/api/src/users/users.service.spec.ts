import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { verifyPassword } from './password.js';
import { UsersService, normalizeEmail } from './users.service.js';

/** The P2002 error as Prisma 7 + the pg driver adapter really throws it. */
function uniqueViolation(index: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: {
      modelName: 'User',
      driverAdapterError: { cause: { constraint: { index } } },
    },
  });
}

// Unit test: a fake PrismaService with only the methods UsersService uses.
// Hashing is real (argon2), so we can check what would be stored.
describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    prisma = { user: { create: vi.fn(), findUnique: vi.fn() } };
    service = new UsersService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    const input = {
      email: '  Rahim@Example.COM ',
      password: 'correct horse battery staple',
      role: 'patient' as const,
      patientId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    };

    it('stores a normalised email and a hash, never the password', async () => {
      prisma.user.create.mockResolvedValue({ id: 'u1' });

      await service.create(input);

      const { data, omit } = prisma.user.create.mock.calls[0][0];
      expect(data.email).toBe('rahim@example.com');
      expect(data.role).toBe('patient');
      expect(data.patientId).toBe(input.patientId);
      expect(data).not.toHaveProperty('password');
      expect(data.passwordHash).not.toContain(input.password);
      expect(await verifyPassword(data.passwordHash, input.password)).toBe(
        true,
      );
      // ...and the hash is left out of what comes back.
      expect(omit).toEqual({ passwordHash: true });
    });

    it.each([
      ['User_email_key', 'An account with this email already exists'],
      ['User_patientId_key', 'This patient already has an account'],
      ['User_practitionerId_key', 'This practitioner already has an account'],
    ])('turns a duplicate (%s) into 409 Conflict', async (index, message) => {
      prisma.user.create.mockRejectedValue(uniqueViolation(index));

      const error = await service.create(input).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).toBe(message);
    });

    it('rethrows any other error unchanged', async () => {
      const boom = new Error('connection lost');
      prisma.user.create.mockRejectedValue(boom);

      await expect(service.create(input)).rejects.toBe(boom);
    });
  });

  it('findById leaves the hash out', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await service.findById('u1');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      omit: { passwordHash: true },
    });
  });

  it('findByEmailForLogin normalises the email and keeps the hash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await service.findByEmailForLogin(' RAHIM@example.com');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'rahim@example.com' },
    });
  });

  it('normalizeEmail trims and lowercases', () => {
    expect(normalizeEmail('  A.B@Mail.Example ')).toBe('a.b@mail.example');
  });
});
