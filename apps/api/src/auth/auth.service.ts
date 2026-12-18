import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { Role } from '../generated/prisma/client.js';
import { PatientService } from '../fhir/patient/patient.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, verifyPassword } from '../users/password.js';
import { type PublicUser, UsersService } from '../users/users.service.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

/**
 * What we put inside the token. Signed, NOT encrypted: anyone with the token
 * can read it (paste one into jwt.io). So: ids and role only, never medical
 * data or anything secret. `sub` ("subject") is the standard JWT claim for
 * "who this token is about". https://datatracker.ietf.org/doc/html/rfc7519#section-4.1
 */
export interface JwtPayload {
  sub: string;
  role: Role;
  patientId: string | null;
  practitionerId: string | null;
}

/** Response of register and login. */
export interface AuthResponse {
  accessToken: string;
  user: Pick<PublicUser, 'id' | 'role' | 'patientId' | 'practitionerId'>;
}

/** Response of GET /api/auth/me. */
export type MeResponse = Pick<
  PublicUser,
  'id' | 'email' | 'role' | 'patientId' | 'practitionerId'
>;

const INVALID_LOGIN = 'Invalid email or password';

/**
 * Register and login. Issues tokens; JwtStrategy checks them.
 * https://docs.nestjs.com/security/authentication#jwt-token
 */
@Injectable()
export class AuthService {
  /** See verifyAgainstDummy(). Made once, on the first unknown-email login. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly patientService: PatientService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * Creates a Patient and its User in ONE transaction: both or neither.
   * If the user insert fails (email taken → 409), Postgres rolls back the
   * patient insert too, so there's no Patient without an account.
   * https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions
   */
  async register(input: RegisterInput): Promise<AuthResponse> {
    const user = await this.prisma.$transaction(async (tx) => {
      // `tx` is a Prisma client bound to this transaction; every query
      // made with it is inside the same BEGIN ... COMMIT.
      const patient = await this.patientService.create(
        toFhirPatient(input),
        tx,
      );
      return this.usersService.create(
        {
          email: input.email,
          password: input.password,
          role: 'patient',
          patientId: patient.id,
        },
        tx,
      );
    });
    return this.issueToken(user);
  }

  /**
   * Same 401 and same message for "no such email" and "wrong password", so
   * the response doesn't tell an attacker which emails have accounts
   * ("user enumeration"). Same *time* too: see verifyAgainstDummy().
   */
  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.usersService.findByEmailForLogin(input.email);
    if (!user) {
      await this.verifyAgainstDummy(input.password);
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    return this.issueToken(user);
  }

  /**
   * The account behind a token, fresh from the database. 401 if it's gone:
   * the token is still validly signed, but there's nobody behind it.
   */
  async me(userId: string): Promise<MeResponse> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    const { id, email, role, patientId, practitionerId } = user;
    return { id, email, role, patientId, practitionerId };
  }

  private async issueToken({
    id,
    role,
    patientId,
    practitionerId,
  }: AuthResponse['user']): Promise<AuthResponse> {
    const payload: JwtPayload = { sub: id, role, patientId, practitionerId };
    // Secret and lifetime come from JwtModule.registerAsync (auth.module.ts).
    const accessToken = await this.jwtService.signAsync(payload);
    return {
      accessToken,
      user: { id, role, patientId, practitionerId },
    };
  }

  /**
   * A real login spends ~0.1 s in argon2. Returning at once for an unknown
   * email would let an attacker tell the two cases apart by timing. So we
   * spend the same time checking against a throwaway hash. The result is
   * ignored: the login fails either way.
   */
  private async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= hashPassword('dummy password, never matches anything');
    await verifyPassword(await this.dummyHash, password);
  }
}

/** Register form → FHIR Patient (what PatientService stores). */
export function toFhirPatient(input: RegisterInput): FhirPatient {
  return {
    resourceType: 'Patient',
    active: true,
    name: [{ use: 'official', family: input.family, given: [input.given] }],
    gender: input.gender,
    birthDate: input.birthDate,
  };
}
