import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import {
  Prisma,
  type Practitioner as PractitionerRow,
} from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { parsePractitionerSearch } from './practitioner-search.js';
import { PractitionerService } from './practitioner.service.js';

const ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';

const ADMIN: AuthUser = {
  userId: 'u-admin',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
/** The practitioner whose own record is ID. */
const SELF: AuthUser = { ...ADMIN, role: 'practitioner', practitionerId: ID };

const body: FhirPractitioner = {
  resourceType: 'Practitioner',
  name: [{ family: 'Karim' }],
};

const row: PractitionerRow = {
  id: ID,
  versionId: 1,
  lastUpdated: new Date('2026-12-18T10:00:00Z'),
  resource: { resourceType: 'Practitioner', name: [{ family: 'Karim' }] },
  family: 'Karim',
  given: null,
  active: true,
};

// Unit test: a fake PrismaService with only the methods the service uses.
describe('PractitionerService', () => {
  let service: PractitionerService;
  let prisma: {
    practitioner: {
      create: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      practitioner: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
      $transaction: vi.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    service = new PractitionerService(prisma as unknown as PrismaService);
  });

  it('create uses the transaction client when it gets one', async () => {
    const tx = { practitioner: { create: vi.fn().mockResolvedValue(row) } };

    const result = await service.create(
      body,
      tx as unknown as Prisma.TransactionClient,
    );

    expect(result.id).toBe(ID);
    expect(tx.practitioner.create).toHaveBeenCalledOnce();
    expect(prisma.practitioner.create).not.toHaveBeenCalled();
  });

  describe('findById', () => {
    it('returns the FHIR resource', async () => {
      prisma.practitioner.findUnique.mockResolvedValue(row);

      expect(await service.findById(ID)).toMatchObject({ ...body, id: ID });
    });

    it('404 when there is no row', async () => {
      prisma.practitioner.findUnique.mockResolvedValue(null);

      await expect(service.findById(ID)).rejects.toThrow(
        new NotFoundException(`Practitioner/${ID} not found`),
      );
    });
  });

  it('search counts and fetches one page with the same where', async () => {
    prisma.practitioner.count.mockResolvedValue(12);
    prisma.practitioner.findMany.mockResolvedValue([row]);

    const result = await service.search(
      parsePractitionerSearch({ active: 'true', _count: '5', _offset: '10' }),
    );

    const where = { AND: [{ OR: [{ active: true }] }] };
    expect(prisma.practitioner.count).toHaveBeenCalledWith({ where });
    expect(prisma.practitioner.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ family: 'asc' }, { given: 'asc' }, { id: 'asc' }],
      skip: 10,
      take: 5,
    });
    expect(result.total).toBe(12);
    expect(result.practitioners.map((p) => p.id)).toEqual([ID]);
  });

  describe('update', () => {
    it.each([
      ['an admin', ADMIN],
      ['the practitioner themself', SELF],
    ])('%s may update; the version goes up by 1', async (_label, user) => {
      prisma.practitioner.update.mockResolvedValue({ ...row, versionId: 2 });

      const result = await service.update(ID, body, user);

      expect(prisma.practitioner.update).toHaveBeenCalledWith({
        where: { id: ID },
        data: expect.objectContaining({
          family: 'Karim',
          versionId: { increment: 1 },
        }),
      });
      expect(result.meta?.versionId).toBe('2');
    });

    it.each<[string, AuthUser]>([
      ['another practitioner', { ...SELF, practitionerId: OTHER_ID }],
      [
        'a practitioner with no linked record',
        { ...SELF, practitionerId: null },
      ],
      ['a patient', { ...ADMIN, role: 'patient', patientId: ID }],
    ])('403 for %s, without touching the database', async (_label, user) => {
      await expect(service.update(ID, body, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.practitioner.update).not.toHaveBeenCalled();
    });

    it('turns P2025 (no such row) into a 404', async () => {
      prisma.practitioner.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: 'test',
        }),
      );

      await expect(service.update(ID, body, ADMIN)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lets any other error through unchanged', async () => {
      const boom = new Error('connection lost');
      prisma.practitioner.update.mockRejectedValue(boom);

      await expect(service.update(ID, body, ADMIN)).rejects.toBe(boom);
    });
  });
});
