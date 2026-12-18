import { ConflictException } from '@nestjs/common';
import type { PractitionerService } from '../fhir/practitioner/practitioner.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { UsersService } from '../users/users.service.js';
import type { CreatePractitionerInput } from './admin.schema.js';
import { AdminService, toFhirPractitioner } from './admin.service.js';

const PRACTITIONER_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const input: CreatePractitionerInput = {
  email: 'dr.nusrat@example.com',
  password: 'a long first passphrase',
  given: 'Nusrat',
  family: 'Karim',
  prefix: 'Dr.',
  qualification: 'MBBS',
};

describe('AdminService.createPractitioner', () => {
  const TX = { fake: 'transaction client' };
  const prisma = {
    $transaction: (fn: (tx: unknown) => unknown) => fn(TX),
  };
  const practitioners = { create: vi.fn() };
  const users = { create: vi.fn() };
  const service = new AdminService(
    prisma as unknown as PrismaService,
    practitioners as unknown as PractitionerService,
    users as unknown as UsersService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    practitioners.create.mockResolvedValue({ id: PRACTITIONER_ID });
  });

  it('creates both in the same transaction, linked by practitionerId', async () => {
    const account = {
      id: 'u1',
      email: input.email,
      role: 'practitioner',
      practitionerId: PRACTITIONER_ID,
    };
    users.create.mockResolvedValue({ ...account, createdAt: new Date() });

    expect(await service.createPractitioner(input)).toEqual(account);

    expect(practitioners.create).toHaveBeenCalledWith(
      toFhirPractitioner(input),
      TX,
    );
    expect(users.create).toHaveBeenCalledWith(
      {
        email: input.email,
        password: input.password,
        role: 'practitioner',
        practitionerId: PRACTITIONER_ID,
      },
      TX,
    );
  });

  it('passes on the 409 for a taken email', async () => {
    const conflict = new ConflictException('taken');
    users.create.mockRejectedValue(conflict);

    await expect(service.createPractitioner(input)).rejects.toBe(conflict);
  });
});

describe('toFhirPractitioner', () => {
  it('maps every field', () => {
    expect(toFhirPractitioner(input)).toEqual({
      resourceType: 'Practitioner',
      active: true,
      name: [
        {
          use: 'official',
          family: 'Karim',
          given: ['Nusrat'],
          prefix: ['Dr.'],
        },
      ],
      qualification: [{ code: { text: 'MBBS' } }],
    });
  });

  it('leaves out optional fields that were not sent', () => {
    const result = toFhirPractitioner({
      ...input,
      prefix: undefined,
      qualification: undefined,
    });

    expect(result).not.toHaveProperty('qualification');
    expect(result.name?.[0]).not.toHaveProperty('prefix');
  });
});
