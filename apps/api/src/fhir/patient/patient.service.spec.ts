import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import {
  Prisma,
  type Patient as PatientRow,
} from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { parsePatientSearch } from './patient-search.js';
import { patientsVisibleTo } from './patient-where.js';
import { PatientService } from './patient.service.js';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';

const ADMIN: AuthUser = {
  userId: 'u-admin',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
/** The patient whose own record is ID. */
const OWNER: AuthUser = {
  userId: 'u-owner',
  role: 'patient',
  patientId: ID,
  practitionerId: null,
};

const DOCTOR: AuthUser = {
  userId: 'u-doctor',
  role: 'practitioner',
  patientId: null,
  practitionerId: OTHER_ID,
};

/** A row as Prisma would return it. */
function makeRow(overrides: Partial<PatientRow> = {}): PatientRow {
  return {
    id: ID,
    versionId: 1,
    lastUpdated: new Date('2026-12-16T10:00:00Z'),
    resource: { resourceType: 'Patient', gender: 'female' },
    family: null,
    given: null,
    birthDate: null,
    gender: 'female',
    active: true,
    ...overrides,
  };
}

/** The error Prisma throws when update/delete can't find the row. */
function recordNotFoundError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Record not found', {
    code: 'P2025',
    clientVersion: 'test',
  });
}

// Unit test: a fake PrismaService with only the methods PatientService uses.
// No database, no Nest testing module: just `new PatientService(fake)`.
describe('PatientService', () => {
  let service: PatientService;
  let prisma: {
    patient: {
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      patient: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
      // The array form of $transaction: run the queries, return their results
      // in the same order. A fake that just awaits them is enough here.
      $transaction: vi.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    service = new PatientService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('saves the mapped columns and returns the FHIR resource', async () => {
      prisma.patient.create.mockResolvedValue(makeRow());
      const input: FhirPatient = {
        resourceType: 'Patient',
        id: 'client-id',
        gender: 'female',
      };

      const result = await service.create(input);

      // The mapper's output goes to Prisma: no client id, search columns set.
      expect(prisma.patient.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          resource: { resourceType: 'Patient', gender: 'female' },
          gender: 'female',
        }),
      });
      // The database's id and version come back, not the client's.
      expect(result).toMatchObject({
        resourceType: 'Patient',
        id: ID,
        meta: { versionId: '1' },
      });
    });
  });

  describe('findById', () => {
    it('returns the patient when the row exists', async () => {
      prisma.patient.findFirst.mockResolvedValue(makeRow());

      const result = await service.findById(ID, ADMIN);

      expect(prisma.patient.findFirst).toHaveBeenCalledWith({
        where: { AND: [{}, { id: ID }] },
      });
      expect(result.id).toBe(ID);
    });

    it('a practitioner: looks only among their own patients', async () => {
      prisma.patient.findFirst.mockResolvedValue(makeRow());
      await service.findById(ID, DOCTOR);
      expect(prisma.patient.findFirst).toHaveBeenCalledWith({
        where: { AND: [patientsVisibleTo(DOCTOR), { id: ID }] },
      });
    });

    it('throws NotFoundException when there is no row', async () => {
      prisma.patient.findFirst.mockResolvedValue(null);

      await expect(service.findById(ID, ADMIN)).rejects.toThrow(
        new NotFoundException(`Patient/${ID} not found`),
      );
    });
  });

  describe('ownership', () => {
    const body: FhirPatient = { resourceType: 'Patient' };

    it('a patient can read and update their own record', async () => {
      prisma.patient.findFirst.mockResolvedValue(makeRow());
      prisma.patient.update.mockResolvedValue(makeRow({ versionId: 2 }));

      expect((await service.findById(ID, OWNER)).id).toBe(ID);
      expect((await service.update(ID, body, OWNER)).id).toBe(ID);
    });

    it.each<[string, AuthUser]>([
      ['another patient', { ...OWNER, patientId: OTHER_ID }],
      [
        'a patient account with no linked Patient',
        { ...OWNER, patientId: null },
      ],
    ])('403 for %s, without touching the database', async (_, user) => {
      await expect(service.findById(ID, user)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.update(ID, body, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.patient.findFirst).not.toHaveBeenCalled();
      expect(prisma.patient.update).not.toHaveBeenCalled();
    });
  });

  describe('search', () => {
    it('counts and fetches one page with the same where, in a transaction', async () => {
      prisma.patient.count.mockResolvedValue(42);
      prisma.patient.findMany.mockResolvedValue([makeRow()]);
      const search = parsePatientSearch({
        gender: 'female',
        _count: '5',
        _offset: '10',
      });

      const result = await service.search(search, DOCTOR);

      const where = {
        AND: [
          patientsVisibleTo(DOCTOR),
          { AND: [{ gender: { in: ['female'] } }] },
        ],
      };
      expect(prisma.patient.count).toHaveBeenCalledWith({ where });
      expect(prisma.patient.findMany).toHaveBeenCalledWith({
        where,
        orderBy: [{ family: 'asc' }, { given: 'asc' }, { id: 'asc' }],
        skip: 10,
        take: 5,
      });
      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(result.total).toBe(42);
      expect(result.patients).toEqual([
        expect.objectContaining({ resourceType: 'Patient', id: ID }),
      ]);
    });
  });

  describe('update', () => {
    it('replaces the data and asks the database to add 1 to versionId', async () => {
      prisma.patient.update.mockResolvedValue(
        makeRow({ versionId: 2, gender: 'other' }),
      );

      const result = await service.update(
        ID,
        {
          resourceType: 'Patient',
          gender: 'other',
        },
        ADMIN,
      );

      expect(prisma.patient.update).toHaveBeenCalledWith({
        where: { id: ID },
        data: expect.objectContaining({
          gender: 'other',
          versionId: { increment: 1 },
        }),
      });
      expect(result.meta?.versionId).toBe('2');
    });

    it('turns Prisma P2025 (no such row) into NotFoundException', async () => {
      prisma.patient.update.mockRejectedValue(recordNotFoundError());

      await expect(
        service.update(ID, { resourceType: 'Patient' }, ADMIN),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets any other error through unchanged', async () => {
      const boom = new Error('connection lost');
      prisma.patient.update.mockRejectedValue(boom);

      await expect(
        service.update(ID, { resourceType: 'Patient' }, ADMIN),
      ).rejects.toBe(boom);
    });
  });
});
