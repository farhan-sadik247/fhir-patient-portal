import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import { toObservationData } from './observation.mapper.js';
import { parseObservationSearch } from './observation-search.js';
import { observationsVisibleTo } from './observation-where.js';
import { ObservationService } from './observation.service.js';

const ID = '2b3c4d5e-6f70-4182-93a4-b5c6d7e8f901';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const ENCOUNTER_ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: PATIENT_ID };
const DOCTOR: AuthUser = {
  ...ADMIN,
  role: 'practitioner',
  practitionerId: DOCTOR_ID,
};
const UNLINKED: AuthUser = { ...DOCTOR, practitionerId: null };

const sugar: FhirObservation = {
  resourceType: 'Observation',
  status: 'final',
  category: [{ coding: [{ code: 'laboratory' }] }],
  code: { coding: [{ system: 'http://loinc.org', code: '1558-6' }] },
  subject: { reference: `Patient/${PATIENT_ID}` },
  performer: [{ reference: `Practitioner/${DOCTOR_ID}` }],
  encounter: { reference: `Encounter/${ENCOUNTER_ID}` },
  effectiveDateTime: '2026-12-20T03:00:00Z',
  valueQuantity: { value: 108, unit: 'mg/dL' },
};
const cancelled: FhirObservation = { ...sugar, status: 'cancelled' };
const row = {
  ...toObservationData(sugar),
  id: ID,
  versionId: 1,
  lastUpdated: new Date('2026-12-20T04:00:00Z'),
};

/** An error shaped like the ones Prisma 7 + adapter-pg really throws. */
function dbError(code: string, index?: string) {
  return new Prisma.PrismaClientKnownRequestError('database says no', {
    code,
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  });
}

describe('ObservationService', () => {
  const prisma = {
    observation: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
    },
    patient: { findFirst: vi.fn() },
    encounter: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
  const service = new ObservationService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.observation.create.mockResolvedValue(row);
    prisma.observation.findFirst.mockResolvedValue(row);
    prisma.observation.update.mockResolvedValue(row);
    prisma.patient.findFirst.mockResolvedValue({ id: PATIENT_ID });
    prisma.encounter.findFirst.mockResolvedValue({ id: ENCOUNTER_ID });
  });

  describe('create', () => {
    it('a doctor records a result of their own patient', async () => {
      expect(await service.create(sugar, DOCTOR)).toMatchObject({ id: ID });
      expect(prisma.patient.findFirst).toHaveBeenCalledWith({
        where: { AND: [patientsVisibleTo(DOCTOR), { id: PATIENT_ID }] },
        select: { id: true },
      });
      expect(prisma.encounter.findFirst).toHaveBeenCalledWith({
        where: { id: ENCOUNTER_ID, patientId: PATIENT_ID },
        select: { id: true },
      });
      expect(prisma.observation.create).toHaveBeenCalledWith({
        data: toObservationData(sugar),
      });
    });

    it('an admin may leave out the performer', async () => {
      await service.create({ ...sugar, performer: undefined }, ADMIN);
      expect(prisma.observation.create).toHaveBeenCalled();
    });

    it.each<[string, FhirObservation, AuthUser]>([
      ['a doctor using another name', sugar, { ...DOCTOR, practitionerId: ID }],
      ['a doctor without a performer', { ...sugar, performer: [] }, DOCTOR],
      // Both sides are null here: they must not count as "the same".
      [
        'an unlinked doctor, no performer',
        { ...sugar, performer: [] },
        UNLINKED,
      ],
      ['the patient', sugar, PATIENT],
    ])('403 for %s, without any query', async (_label, body, user) => {
      await expect(service.create(body, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.patient.findFirst).not.toHaveBeenCalled();
      expect(prisma.observation.create).not.toHaveBeenCalled();
    });

    it("403 when it is not the doctor's patient", async () => {
      prisma.patient.findFirst.mockResolvedValue(null);
      await expect(service.create(sugar, DOCTOR)).rejects.toThrow(
        'You can only do this for your own patients',
      );
      expect(prisma.observation.create).not.toHaveBeenCalled();
    });

    it('400 when the encounter is of another patient', async () => {
      prisma.encounter.findFirst.mockResolvedValue(null);
      await expect(service.create(sugar, ADMIN)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.observation.create).not.toHaveBeenCalled();
    });

    it('400 when it is already cancelled', async () => {
      await expect(service.create(cancelled, ADMIN)).rejects.toThrow(
        BadRequestException,
      );
    });

    it.each([
      ['Observation_patientId_fkey', `subject: Patient/${PATIENT_ID}`],
      ['Observation_performerId_fkey', `performer: Practitioner/${DOCTOR_ID}`],
    ])('400 naming the unknown person for %s', async (index, who) => {
      prisma.observation.create.mockRejectedValue(dbError('P2003', index));
      await expect(service.create(sugar, ADMIN)).rejects.toThrow(
        new BadRequestException(`${who} does not exist`),
      );
    });

    it('lets an unexpected error through unchanged', async () => {
      const error = new Error('connection lost');
      prisma.observation.create.mockRejectedValue(error);
      await expect(service.create(sugar, ADMIN)).rejects.toBe(error);
    });
  });

  describe('findById', () => {
    it('looks only among the results the user may see', async () => {
      expect((await service.findById(ID, PATIENT)).id).toBe(ID);
      expect(prisma.observation.findFirst).toHaveBeenCalledWith({
        where: { AND: [observationsVisibleTo(PATIENT), { id: ID }] },
      });
    });

    it('404 when there is no such row', async () => {
      prisma.observation.findFirst.mockResolvedValue(null);
      await expect(service.findById(ID, DOCTOR)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('search counts and fetches with the same, limited where', async () => {
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
    prisma.observation.count.mockResolvedValue(7);
    prisma.observation.findMany.mockResolvedValue([row]);

    const result = await service.search(
      parseObservationSearch({ code: '1558-6', _count: '5', _offset: '5' }),
      PATIENT,
    );

    const where = {
      AND: [observationsVisibleTo(PATIENT), { code: { in: ['1558-6'] } }],
    };
    expect(prisma.observation.count).toHaveBeenCalledWith({ where });
    expect(prisma.observation.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ effectiveDate: 'desc' }, { id: 'asc' }],
      skip: 5,
      take: 5,
    });
    expect(result.total).toBe(7);
    expect(result.observations.map((o) => o.id)).toEqual([ID]);
  });

  describe('update', () => {
    it('saves only if the version is still the one read', async () => {
      await service.update(ID, cancelled, DOCTOR);
      expect(prisma.observation.update).toHaveBeenCalledWith({
        where: { id: ID, versionId: 1 },
        data: { ...toObservationData(cancelled), versionId: { increment: 1 } },
      });
    });

    it('404 when the user cannot see it', async () => {
      prisma.observation.findFirst.mockResolvedValue(null);
      await expect(service.update(ID, sugar, DOCTOR)).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each<[string, string | null, string]>([
      ["changing another doctor's, even in your own name", ID, DOCTOR_ID],
      ['changing one that nobody recorded (an upload)', null, DOCTOR_ID],
      ["putting another doctor's name on yours", DOCTOR_ID, ID],
    ])('403 for %s', async (_label, performerId, signs) => {
      prisma.observation.findFirst.mockResolvedValue({ ...row, performerId });
      const body = {
        ...sugar,
        performer: [{ reference: `Practitioner/${signs}` }],
      };
      await expect(service.update(ID, body, DOCTOR)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.observation.update).not.toHaveBeenCalled();
    });

    it('400 for another patient, also for an admin', async () => {
      const body = { ...sugar, subject: { reference: `Patient/${ID}` } };
      await expect(service.update(ID, body, ADMIN)).rejects.toThrow(
        'subject: the patient cannot change',
      );
      expect(prisma.observation.update).not.toHaveBeenCalled();
    });

    it.each([
      ['preliminary', 'final', true],
      ['preliminary', 'cancelled', true],
      ['final', 'final', true],
      ['final', 'cancelled', true],
      ['final', 'preliminary', false],
      ['cancelled', 'final', false],
      ['cancelled', 'preliminary', false],
    ] as const)('%s → %s: allowed? %s', async (from, to, allowed) => {
      prisma.observation.findFirst.mockResolvedValue({ ...row, status: from });
      const result = service.update(ID, { ...sugar, status: to }, ADMIN);
      if (allowed) {
        await expect(result).resolves.toBeDefined();
      } else {
        await expect(result).rejects.toThrow(BadRequestException);
      }
    });

    it('409 when someone else changed it first', async () => {
      prisma.observation.update.mockRejectedValue(dbError('P2025'));
      await expect(service.update(ID, sugar, DOCTOR)).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
