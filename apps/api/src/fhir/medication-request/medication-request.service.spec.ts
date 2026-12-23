import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { RemindersService } from '../../reminders/reminders.service.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import { toMedicationRequestData } from './medication-request.mapper.js';
import { parseMedicationRequestSearch } from './medication-request-search.js';
import { prescriptionsVisibleTo } from './medication-request-where.js';
import { MedicationRequestService } from './medication-request.service.js';

const ID = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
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
const OTHER_DOCTOR: AuthUser = { ...DOCTOR, practitionerId: ID };

const active: FhirMedicationRequest = {
  resourceType: 'MedicationRequest',
  status: 'active',
  intent: 'order',
  medicationCodeableConcept: { text: 'Amlodipine 5 mg tablet' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  requester: { reference: `Practitioner/${DOCTOR_ID}` },
  encounter: { reference: `Encounter/${ENCOUNTER_ID}` },
  authoredOn: '2026-12-23T04:15:00Z',
  dosageInstruction: [{ text: '1 tablet once a day' }],
};
const stopped: FhirMedicationRequest = { ...active, status: 'stopped' };
const row = {
  ...toMedicationRequestData(active),
  id: ID,
  versionId: 1,
  lastUpdated: new Date('2026-12-23T04:15:00Z'),
};

/** An error shaped like the ones Prisma 7 + adapter-pg really throws. */
function dbError(code: string, index?: string) {
  return new Prisma.PrismaClientKnownRequestError('database says no', {
    code,
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  });
}

describe('MedicationRequestService', () => {
  const prisma = {
    medicationRequest: {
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
  const reminders = { replaceFor: vi.fn() };
  const service = new MedicationRequestService(
    prisma as unknown as PrismaService,
    reminders as unknown as RemindersService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    // Runs the callback with the same fake as `tx`.
    prisma.$transaction.mockImplementation(
      (work: (tx: unknown) => Promise<unknown>) => work(prisma),
    );
    prisma.medicationRequest.create.mockResolvedValue(row);
    prisma.medicationRequest.findFirst.mockResolvedValue(row);
    prisma.medicationRequest.update.mockResolvedValue(row);
    prisma.patient.findFirst.mockResolvedValue({ id: PATIENT_ID });
    prisma.encounter.findFirst.mockResolvedValue({ id: ENCOUNTER_ID });
  });

  describe('create', () => {
    it('a doctor prescribes for their own patient', async () => {
      expect(await service.create(active, DOCTOR)).toMatchObject({ id: ID });
      expect(prisma.patient.findFirst).toHaveBeenCalledWith({
        where: { AND: [patientsVisibleTo(DOCTOR), { id: PATIENT_ID }] },
        select: { id: true },
      });
      expect(prisma.encounter.findFirst).toHaveBeenCalledWith({
        where: { id: ENCOUNTER_ID, patientId: PATIENT_ID },
        select: { id: true },
      });
      expect(prisma.medicationRequest.create).toHaveBeenCalledWith({
        data: toMedicationRequestData(active),
      });
    });

    it('an admin prescribes for anyone; no encounter, no check', async () => {
      await service.create({ ...active, encounter: undefined }, ADMIN);
      expect(prisma.patient.findFirst).not.toHaveBeenCalled();
      expect(prisma.encounter.findFirst).not.toHaveBeenCalled();
      expect(prisma.medicationRequest.create).toHaveBeenCalled();
    });

    it.each<[string, AuthUser]>([
      ['another practitioner', OTHER_DOCTOR],
      ['a practitioner with no link', { ...DOCTOR, practitionerId: null }],
      ['the patient', PATIENT],
    ])('403 for %s, without any query', async (_label, user) => {
      await expect(service.create(active, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.patient.findFirst).not.toHaveBeenCalled();
      expect(prisma.medicationRequest.create).not.toHaveBeenCalled();
    });

    it("403 when it is not the doctor's patient", async () => {
      prisma.patient.findFirst.mockResolvedValue(null);
      await expect(service.create(active, DOCTOR)).rejects.toThrow(
        'You can only do this for your own patients',
      );
      expect(prisma.medicationRequest.create).not.toHaveBeenCalled();
    });

    it('400 when the encounter is of another patient', async () => {
      prisma.encounter.findFirst.mockResolvedValue(null);
      await expect(service.create(active, ADMIN)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.medicationRequest.create).not.toHaveBeenCalled();
    });

    it('400 when it is not active', async () => {
      await expect(service.create(stopped, ADMIN)).rejects.toThrow(
        BadRequestException,
      );
    });

    it.each([
      ['MedicationRequest_patientId_fkey', `subject: Patient/${PATIENT_ID}`],
      [
        'MedicationRequest_requesterId_fkey',
        `requester: Practitioner/${DOCTOR_ID}`,
      ],
    ])('400 naming the unknown person for %s', async (index, who) => {
      prisma.medicationRequest.create.mockRejectedValue(
        dbError('P2003', index),
      );
      await expect(service.create(active, ADMIN)).rejects.toThrow(
        new BadRequestException(`${who} does not exist`),
      );
    });

    it('lets an unexpected error through unchanged', async () => {
      const error = new Error('connection lost');
      prisma.medicationRequest.create.mockRejectedValue(error);
      await expect(service.create(active, ADMIN)).rejects.toBe(error);
    });
  });

  it('create and update renew the reminders in the same transaction', async () => {
    await service.create(active, DOCTOR);
    await service.update(ID, stopped, DOCTOR);
    // `prisma` is the `tx` here: see beforeEach.
    expect(reminders.replaceFor.mock.calls).toEqual([
      [ID, active, prisma],
      [ID, stopped, prisma],
    ]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  describe('findById', () => {
    it('looks only among the prescriptions the user may see', async () => {
      expect((await service.findById(ID, PATIENT)).id).toBe(ID);
      expect(prisma.medicationRequest.findFirst).toHaveBeenCalledWith({
        where: { AND: [prescriptionsVisibleTo(PATIENT), { id: ID }] },
      });
    });

    it('404 when there is no such row', async () => {
      prisma.medicationRequest.findFirst.mockResolvedValue(null);
      await expect(service.findById(ID, DOCTOR)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('search counts and fetches with the same, limited where', async () => {
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
    prisma.medicationRequest.count.mockResolvedValue(7);
    prisma.medicationRequest.findMany.mockResolvedValue([row]);

    const result = await service.search(
      parseMedicationRequestSearch({
        status: 'active',
        _count: '5',
        _offset: '5',
      }),
      PATIENT,
    );

    const where = {
      AND: [prescriptionsVisibleTo(PATIENT), { status: { in: ['active'] } }],
    };
    expect(prisma.medicationRequest.count).toHaveBeenCalledWith({ where });
    expect(prisma.medicationRequest.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ authoredOn: 'desc' }, { id: 'asc' }],
      skip: 5,
      take: 5,
    });
    expect(result.total).toBe(7);
    expect(result.requests.map((r) => r.id)).toEqual([ID]);
  });

  describe('update', () => {
    it('saves only if the version is still the one read', async () => {
      await service.update(ID, stopped, DOCTOR);
      expect(prisma.medicationRequest.update).toHaveBeenCalledWith({
        where: { id: ID, versionId: 1 },
        data: {
          ...toMedicationRequestData(stopped),
          versionId: { increment: 1 },
        },
      });
    });

    it('404 when the user cannot see it', async () => {
      prisma.medicationRequest.findFirst.mockResolvedValue(null);
      await expect(service.update(ID, stopped, DOCTOR)).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each<[string, string, string]>([
      ["changing another doctor's, even signed as yourself", ID, DOCTOR_ID],
      ["signing your own with another doctor's name", DOCTOR_ID, ID],
    ])('403 for %s', async (_label, wrote, signs) => {
      prisma.medicationRequest.findFirst.mockResolvedValue({
        ...row,
        requesterId: wrote,
      });
      const body = {
        ...stopped,
        requester: { reference: `Practitioner/${signs}` },
      };
      await expect(service.update(ID, body, DOCTOR)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.medicationRequest.update).not.toHaveBeenCalled();
    });

    it('400 for another patient, also for an admin', async () => {
      const body = { ...active, subject: { reference: `Patient/${ID}` } };
      await expect(service.update(ID, body, ADMIN)).rejects.toThrow(
        'subject: the patient cannot change',
      );
      expect(prisma.medicationRequest.update).not.toHaveBeenCalled();
    });

    it.each(['completed', 'stopped', 'cancelled'])(
      '400 for making a %s one active again',
      async (status) => {
        prisma.medicationRequest.findFirst.mockResolvedValue({
          ...row,
          status,
        });
        await expect(service.update(ID, active, ADMIN)).rejects.toThrow(
          BadRequestException,
        );
        expect(prisma.medicationRequest.update).not.toHaveBeenCalled();
      },
    );

    it('409 when someone else changed it first', async () => {
      prisma.medicationRequest.update.mockRejectedValue(dbError('P2025'));
      await expect(service.update(ID, stopped, DOCTOR)).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
