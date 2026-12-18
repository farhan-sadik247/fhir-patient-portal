import { Injectable } from '@nestjs/common';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import { PractitionerService } from '../fhir/practitioner/practitioner.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type PublicUser, UsersService } from '../users/users.service.js';
import type { CreatePractitionerInput } from './admin.schema.js';

/** The new account. No token: the admin isn't logging in as the doctor. */
export type PractitionerAccount = Pick<
  PublicUser,
  'id' | 'email' | 'role' | 'practitionerId'
>;

/** What only an admin can do. Who may call it is decided in the controller. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly practitionerService: PractitionerService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Creates a Practitioner and its login account in ONE transaction: both or
   * neither (same idea as AuthService.register). If the email is taken, the
   * 409 also undoes the Practitioner insert.
   */
  async createPractitioner(
    input: CreatePractitionerInput,
  ): Promise<PractitionerAccount> {
    const user = await this.prisma.$transaction(async (tx) => {
      const practitioner = await this.practitionerService.create(
        toFhirPractitioner(input),
        tx,
      );
      return this.usersService.create(
        {
          email: input.email,
          password: input.password,
          role: 'practitioner',
          practitionerId: practitioner.id,
        },
        tx,
      );
    });
    const { id, email, role, practitionerId } = user;
    return { id, email, role, practitionerId };
  }
}

/** Admin form → FHIR Practitioner. Fields that weren't sent are left out. */
export function toFhirPractitioner(
  input: CreatePractitionerInput,
): FhirPractitioner {
  return {
    resourceType: 'Practitioner',
    active: true,
    name: [
      {
        use: 'official',
        family: input.family,
        given: [input.given],
        ...(input.prefix && { prefix: [input.prefix] }),
      },
    ],
    ...(input.qualification && {
      qualification: [{ code: { text: input.qualification } }],
    }),
  };
}
