import { NotFoundException } from '@nestjs/common';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import {
  Prisma,
  type Patient as PatientRow,
} from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { PatientService } from './patient.service.js';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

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
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(() => {
    prisma = {
      patient: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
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
      prisma.patient.findUnique.mockResolvedValue(makeRow());

      const result = await service.findById(ID);

      expect(prisma.patient.findUnique).toHaveBeenCalledWith({
        where: { id: ID },
      });
      expect(result.id).toBe(ID);
    });

    it('throws NotFoundException when there is no row', async () => {
      prisma.patient.findUnique.mockResolvedValue(null);

      await expect(service.findById(ID)).rejects.toThrow(
        new NotFoundException(`Patient/${ID} not found`),
      );
    });
  });

  describe('update', () => {
    it('replaces the data and asks the database to add 1 to versionId', async () => {
      prisma.patient.update.mockResolvedValue(
        makeRow({ versionId: 2, gender: 'other' }),
      );

      const result = await service.update(ID, {
        resourceType: 'Patient',
        gender: 'other',
      });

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
        service.update(ID, { resourceType: 'Patient' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets any other error through unchanged', async () => {
      const boom = new Error('connection lost');
      prisma.patient.update.mockRejectedValue(boom);

      await expect(
        service.update(ID, { resourceType: 'Patient' }),
      ).rejects.toBe(boom);
    });
  });
});
