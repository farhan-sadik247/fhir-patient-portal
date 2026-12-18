import { ConflictException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type Role,
  type User as UserRow,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword } from './password.js';

/** A user as the rest of the app sees it: everything except the hash. */
export type PublicUser = Omit<UserRow, 'passwordHash'>;

export interface CreateUserInput {
  email: string;
  /** Plain text. Hashed here; never stored or logged. */
  password: string;
  role: Role;
  /** The linked FHIR Patient, for patient-role users. */
  patientId?: string;
  /** The linked FHIR Practitioner, for practitioner-role users. */
  practitionerId?: string;
}

/** Prisma `omit`: leave the hash out of query results. */
const WITHOUT_HASH = { passwordHash: true } as const;

/**
 * Login accounts (the User table). Not a FHIR resource: no /fhir routes.
 *
 * Rule: the password hash never leaves this service, except through
 * findByEmailForLogin, which only AuthService (next step) should call.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates an account. Duplicate email → 409 Conflict.
   * `db`: a transaction client, to run inside a bigger transaction (see
   * PatientService.create). Default: its own, single query.
   */
  async create(
    input: CreateUserInput,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<PublicUser> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await db.user.create({
        data: {
          email: normalizeEmail(input.email),
          passwordHash,
          role: input.role,
          patientId: input.patientId,
          practitionerId: input.practitionerId,
        },
        omit: WITHOUT_HASH,
      });
    } catch (error) {
      // Let the unique index decide, instead of "find, then create": two
      // requests at the same time could both pass a find (same race as
      // Lesson 13's read-then-write).
      const index = uniqueViolationIndex(error);
      if (index === 'User_email_key') {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      if (index === 'User_patientId_key') {
        throw new ConflictException('This patient already has an account');
      }
      if (index === 'User_practitionerId_key') {
        throw new ConflictException('This practitioner already has an account');
      }
      throw error;
    }
  }

  findById(id: string): Promise<PublicUser | null> {
    return this.prisma.user.findUnique({ where: { id }, omit: WITHOUT_HASH });
  }

  /** The full row, hash included: only for checking a password at login. */
  findByEmailForLogin(email: string): Promise<UserRow | null> {
    return this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
    });
  }
}

/**
 * `" Rahim@Example.COM "` → `"rahim@example.com"`, so one person can't end up
 * with two accounts that differ only in case. (Strictly, the part before @
 * may be case-sensitive, but no real mail provider treats it that way.)
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * P2002 = a unique index rejected the row. Returns the index name
 * (`User_email_key`, `User_patientId_key`), or undefined for any other error.
 *
 * With Prisma 7's driver adapter the name is NOT in `meta.target` (what most
 * tutorials read): it's in `meta.driverAdapterError.cause.constraint.index`.
 * Checked against the real database; see Lesson 19.
 */
export function uniqueViolationIndex(error: unknown): string | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return undefined;
  }
  const meta = error.meta as
    | { driverAdapterError?: { cause?: { constraint?: { index?: string } } } }
    | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.index;
}
