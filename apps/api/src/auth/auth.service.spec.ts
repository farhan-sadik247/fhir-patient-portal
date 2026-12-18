import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { PatientService } from '../fhir/patient/patient.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword } from '../users/password.js';
import type { UsersService } from '../users/users.service.js';
import type { RegisterInput } from './auth.schema.js';
import { AuthService, type JwtPayload, toFhirPatient } from './auth.service.js';

const PATIENT_ID = '3f2b8c1e-5a7d-4e2f-9b1a-6c4d8e2f1a3b';
const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const USER_ID = '0b7e7c1a-2f4d-4c55-9a1e-3d2c1b0a9f8e';

const registerInput: RegisterInput = {
  email: 'ayesha@example.com',
  password: 'a long passphrase here',
  given: 'Ayesha',
  family: 'Rahman',
  gender: 'female',
  birthDate: '1992-03-14',
};

// Unit test: fake Prisma, PatientService and UsersService; a REAL JwtService
// (with a test secret) so we can read back what went into the token.
describe('AuthService', () => {
  const TX = { fake: 'transaction client' };
  let service: AuthService;
  let jwt: JwtService;
  let prisma: { $transaction: ReturnType<typeof vi.fn> };
  let patients: { create: ReturnType<typeof vi.fn> };
  let users: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByEmailForLogin: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    // The fake transaction just runs the callback with a marker object, so
    // we can check both creates received the same `tx`.
    prisma = {
      $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(TX)),
    };
    patients = { create: vi.fn().mockResolvedValue({ id: PATIENT_ID }) };
    users = {
      create: vi.fn(),
      findById: vi.fn(),
      findByEmailForLogin: vi.fn(),
    };
    jwt = new JwtService({
      secret: 'test-secret-'.padEnd(32, 'x'),
      signOptions: { expiresIn: '1h' },
    });
    service = new AuthService(
      prisma as unknown as PrismaService,
      patients as unknown as PatientService,
      users as unknown as UsersService,
      jwt,
    );
  });

  describe('me', () => {
    it('returns the account, without timestamps', async () => {
      const me = {
        id: USER_ID,
        email: 'ayesha@example.com',
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
      };
      users.findById.mockResolvedValue({ ...me, createdAt: new Date() });

      expect(await service.me(USER_ID)).toEqual(me);
      expect(users.findById).toHaveBeenCalledWith(USER_ID);
    });

    it('a practitioner gets their practitionerId, in /me and in the token', async () => {
      const doctor = {
        id: USER_ID,
        email: 'dr.nusrat@example.com',
        role: 'practitioner',
        patientId: null,
        practitionerId: PRACTITIONER_ID,
      };
      users.findById.mockResolvedValue(doctor);
      users.findByEmailForLogin.mockResolvedValue({
        ...doctor,
        passwordHash: await hashPassword('a long passphrase here'),
      });

      expect(await service.me(USER_ID)).toEqual(doctor);
      const { accessToken } = await service.login({
        email: doctor.email,
        password: 'a long passphrase here',
      });
      expect(jwt.decode<JwtPayload>(accessToken)).toMatchObject({
        sub: USER_ID,
        role: 'practitioner',
        patientId: null,
        practitionerId: PRACTITIONER_ID,
      });
    });

    it('401 when the account no longer exists', async () => {
      users.findById.mockResolvedValue(null);

      await expect(service.me(USER_ID)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('register', () => {
    it('creates the Patient and the User with the same transaction', async () => {
      users.create.mockResolvedValue({
        id: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
      });

      await service.register(registerInput);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(patients.create).toHaveBeenCalledWith(
        toFhirPatient(registerInput),
        TX,
      );
      expect(users.create).toHaveBeenCalledWith(
        {
          email: registerInput.email,
          password: registerInput.password,
          role: 'patient',
          patientId: PATIENT_ID,
        },
        TX,
      );
    });

    it('returns a signed token with id, role and patientId (and an expiry)', async () => {
      users.create.mockResolvedValue({
        id: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
      });

      const result = await service.register(registerInput);

      expect(result.user).toEqual({
        id: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
      });
      const payload = await jwt.verifyAsync<
        JwtPayload & { iat: number; exp: number }
      >(result.accessToken);
      expect(payload).toMatchObject({
        sub: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
      });
      expect(payload.exp - payload.iat).toBe(3600);
    });

    it('lets a 409 from UsersService through (the transaction rolls back)', async () => {
      const conflict = new ConflictException('taken');
      users.create.mockRejectedValue(conflict);

      await expect(service.register(registerInput)).rejects.toBe(conflict);
    });
  });

  describe('login', () => {
    beforeAll(async () => {
      storedHash = await hashPassword('the right password');
    });
    let storedHash: string;

    it('returns a token for the right password', async () => {
      users.findByEmailForLogin.mockResolvedValue({
        id: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
        passwordHash: storedHash,
      });

      const result = await service.login({
        email: 'ayesha@example.com',
        password: 'the right password',
      });

      expect(result.user.id).toBe(USER_ID);
      expect(result.accessToken.split('.')).toHaveLength(3);
    });

    it('gives the same 401 for a wrong password and an unknown email', async () => {
      users.findByEmailForLogin.mockResolvedValueOnce({
        id: USER_ID,
        role: 'patient',
        patientId: PATIENT_ID,
        practitionerId: null,
        passwordHash: storedHash,
      });
      const wrongPassword = await service
        .login({ email: 'ayesha@example.com', password: 'wrong' })
        .catch((e: unknown) => e);

      users.findByEmailForLogin.mockResolvedValueOnce(null);
      const unknownEmail = await service
        .login({ email: 'nobody@example.com', password: 'wrong' })
        .catch((e: unknown) => e);

      expect(wrongPassword).toBeInstanceOf(UnauthorizedException);
      expect(unknownEmail).toBeInstanceOf(UnauthorizedException);
      expect((unknownEmail as Error).message).toBe(
        (wrongPassword as Error).message,
      );
    });
  });

  it('toFhirPatient builds an official name and copies gender/birthDate', () => {
    expect(toFhirPatient(registerInput)).toEqual({
      resourceType: 'Patient',
      active: true,
      name: [{ use: 'official', family: 'Rahman', given: ['Ayesha'] }],
      gender: 'female',
      birthDate: '1992-03-14',
    });
  });
});
